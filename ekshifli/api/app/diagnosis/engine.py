"""محرك التشخيص: يحوّل الأدلة (نص، لمبات، رموز، إجابات) إلى أسباب مرتبة للفحص.

الترتيب حتمي وقابل للتتبع: كل نقطة تأتي من قاعدة معرفة منشورة، ويُعرض سببها للمستخدم.
لا تُعرض نسب ثقة رقمية لأن الأوزان لم تُعاير بعد على حالات مؤكدة.
"""

import re
from dataclasses import dataclass, field

from . import knowledge as kb
from .text import find_codes, matches, normalize

GENERAL_QUESTIONS = ["when", "changes", "warning", "recent_repair"]
MAX_QUESTIONS = 6
_WARNING_TO_LIGHT = {"check": "check_engine", "oil": "oil_pressure", "temp": "temperature", "battery": "battery", "brake": "brake"}
# «بعد ما تسخن» تصف وقت ظهور العارض، لا ارتفاع الحرارة نفسه
_WARMED_UP = re.compile(r"(بعد ما|لما|عندما|وقت ما|كيف ما|حتي) (ال\w+ )?(تسخن|يسخن|تحمي|يحمي|سخنت)")


@dataclass
class Evidence:
    description: str = ""
    symptoms: list[str] = field(default_factory=list)
    lights: list[str] = field(default_factory=list)
    codes: list[str] = field(default_factory=list)
    flags: list[str] = field(default_factory=list)
    answers: dict[str, str] = field(default_factory=dict)
    has_audio: bool = False
    has_image: bool = False


def extract_symptoms(text: str) -> tuple[list[str], list[str]]:
    """يستخرج الأعراض وإشارات الخطر من وصف حر باللهجة الليبية أو الفصحى."""
    t = _WARMED_UP.sub(" ", normalize(text))
    symptoms = [k for k, s in kb.SYMPTOMS.items() if matches(s["patterns"], t)]
    overridden = {o for k in symptoms for o in kb.SYMPTOMS[k].get("overrides", [])}
    symptoms = [s for s in symptoms if s not in overridden]
    flags = [k for k, pats in kb.SAFETY_PATTERNS.items() if matches(pats, t)]
    return symptoms, flags


def merge(*lists: list[str]) -> list[str]:
    return list(dict.fromkeys(x for items in lists for x in items))


def effective(e: Evidence) -> tuple[list[str], list[str]]:
    """الأعراض واللمبات بعد إضافة ما تكشفه الإجابات."""
    symptoms, lights = list(e.symptoms), list(e.lights)
    if s := kb.SOUND_TO_SYMPTOM.get(e.answers.get("sound_type", "")):
        symptoms = merge(symptoms, [s])
    if light := _WARNING_TO_LIGHT.get(e.answers.get("warning", "")):
        lights = merge(lights, [light])
    return symptoms, lights


def next_question(e: Evidence) -> str | None:
    symptoms, lights = effective(e)
    queue: list[str] = []
    if e.has_audio and not symptoms:
        queue.append("sound_type")
    for s in symptoms:
        queue += kb.SYMPTOMS[s]["questions"]
    if symptoms or lights or e.codes:
        queue += GENERAL_QUESTIONS
    if lights:  # لا نسأل عن اللمبات بعد أن حددها المستخدم
        queue = [q for q in queue if q != "warning"]
    queue = [q for q in merge(queue) if q not in e.answers]
    asked = len([q for q in e.answers if not q.startswith("_")])
    return queue[0] if queue and asked < MAX_QUESTIONS else None


def safety_flags(e: Evidence) -> list[str]:
    symptoms, lights = effective(e)
    flags = list(e.flags)
    for s in symptoms:
        flags += kb.SYMPTOMS[s].get("flags", [])
    flags += [f for light in lights if (f := kb.LIGHTS[light][4])]
    flags += [kb.OBD_FLAGS[c] for c in e.codes if c in kb.OBD_FLAGS]
    if e.answers.get("temp_gauge") == "red":
        flags.append("overheat")
    if e.answers.get("pedal") == "soft":
        flags.append("brake_failure")
    if e.answers.get("temp_gauge") == "normal" and "temperature" not in lights and "overheat" not in e.flags:
        flags = [f for f in flags if f != "overheat"]
    return merge(flags)


def build_report(e: Evidence, vehicle: dict) -> dict:
    symptoms, lights = effective(e)
    flags = safety_flags(e)
    scores: dict[str, float] = {}
    why: dict[str, dict[str, list[str]]] = {}

    def add(cause: str, weight: float, reason: str | None) -> None:
        scores[cause] = scores.get(cause, 0) + weight
        slot = why.setdefault(cause, {"for": [], "against": []})
        if reason:
            bucket = slot["for" if weight > 0 else "against"]
            if reason not in bucket:
                bucket.append(reason)

    for s in symptoms:
        for cause, weight, reason, rules in kb.SYMPTOMS[s]["causes"]:
            add(cause, weight, reason)
            for q, answer, delta, text in rules:
                if e.answers.get(q) == answer:
                    add(cause, delta, text)
    for light in lights:
        for cause, weight, reason in kb.LIGHTS[light][5]:
            add(cause, weight, f"{kb.LIGHTS[light][0]}: {reason}")
    unknown_codes = []
    for code in e.codes:
        if code not in kb.OBD:
            unknown_codes.append(code)
            continue
        for cause, weight, reason in kb.OBD[code][1]:
            add(cause, weight, f"الرمز {code}: {reason}")

    ranked = sorted((c for c in scores if scores[c] > 0.4), key=lambda c: -scores[c])[:5]
    top = scores[ranked[0]] if ranked else 0
    causes = []
    for c in ranked:
        name, action, parts = kb.CAUSES[c]
        ratio = scores[c] / top
        causes.append({
            "key": c, "name": name, "next": action, "for": why[c]["for"], "against": why[c]["against"],
            "level": "first" if ratio >= 0.8 else "possible" if ratio >= 0.45 else "less", "parts": parts,
        })

    missing = []
    if not vehicle.get("engine"):
        missing.append("سعة أو كود المحرك، وهي ضرورية لمطابقة القطع")
    if not vehicle.get("vin"):
        missing.append("رقم الهيكل للتأكد من توافق القطعة")
    unanswered = [q for q, a in e.answers.items() if a == "unknown"]
    missing += [f"إجابة مؤكدة عن: {kb.QUESTIONS[q][0]}" for q in unanswered if q in kb.QUESTIONS]
    if "check_engine" in lights and not e.codes:
        missing.append("رمز العطل من جهاز OBD")
    if unknown_codes:
        missing.append(f"معنى الرمز {'، '.join(unknown_codes)}: غير موجود في قاعدتنا، وقد يكون خاصاً بالمصنع")

    known = [a for q, a in e.answers.items() if a != "unknown" and not q.startswith("_")]
    if not causes:
        sufficiency = "insufficient"
    elif len(known) >= 3 or [c for c in e.codes if c in kb.OBD]:
        sufficiency = "enough"
    else:
        sufficiency = "limited"

    if flags:
        urgency = "check_now" if set(flags) <= {"airbag"} else "stop"
    elif any(kb.LIGHTS[light][2] == "soon" for light in lights) or symptoms or e.codes:
        urgency = "soon"
    else:
        urgency = "normal"

    blocked = None
    if flags:
        blocked = "توجد إشارة خطر، لذلك لا نقترح شراء قطع قبل أن يفحص مختص السيارة."
    elif sufficiency == "insufficient":
        blocked = "المعطيات غير كافية لترشيح قطع. الفحص لدى مختص هو الخطوة المناسبة."
    part_types = [] if blocked else merge(*[c["parts"] for c in causes if c["level"] != "less"])

    used = []
    if e.description.strip():
        used.append("وصفك للمشكلة")
    if e.has_audio:
        used.append("تسجيل صوتي (تحليل تجريبي)")
    if e.has_image:
        used.append("صورة")
    if e.codes:
        used.append(f"رموز الأعطال: {'، '.join(e.codes)}")
    if lights:
        used.append("لمبات: " + "، ".join(kb.LIGHTS[x][0] for x in lights))
    if known:
        used.append(f"إجابات عن {len(known)} أسئلة" if len(known) > 2 else "إجاباتك عن الأسئلة")

    systems = merge([kb.PART_TYPES[p][3] for c in causes for p in c["parts"]])
    return {
        "summary": "، ".join([kb.SYMPTOMS[s]["name"] for s in symptoms] + [f"{c}: {kb.OBD[c][0]}" for c in e.codes if c in kb.OBD]
                             + [kb.LIGHTS[x][0] for x in lights]) or "لم نتعرف على عارض محدد من المعطيات",
        "evidence": used, "sufficiency": sufficiency, "missing": missing, "causes": causes,
        "urgency": urgency, "safety": [{"key": f, "title": kb.SAFETY[f][0], "advice": kb.SAFETY[f][1]} for f in flags],
        "notes": [kb.SYMPTOMS[s]["note"] for s in symptoms if kb.SYMPTOMS[s].get("note")],
        "purchase_blocked": blocked, "part_types": part_types,
        "specialties": merge([kb.CAUSE_SPECIALTY[s] for s in systems])[:3] or ["computer"],
        "kb_version": kb.KB_VERSION, "kb_reviewed": kb.KB_REVIEWED,
    }


def analyse_text(text: str) -> dict:
    symptoms, flags = extract_symptoms(text)
    t = normalize(text)
    lights = [k for k, pats in kb.LIGHT_PATTERNS.items() if matches(pats, t)]
    return {"symptoms": symptoms, "flags": flags, "codes": find_codes(text), "lights": lights}
