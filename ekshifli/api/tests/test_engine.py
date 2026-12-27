import io
import re
import wave

import numpy as np
import pytest

from app.diagnosis import audio, engine
from app.diagnosis import knowledge as kb
from app.diagnosis.text import find_codes

CAR = {"engine": "1.6", "vin": None}


@pytest.mark.parametrize(("text", "symptom"), [
    ("تطلع صفارة أول ما نشغلها الصبح", "squeal_start"), ("السيارة ترجف وهي واقفة", "vibration_idle"), ("ترجف في الطريق على سرعة 100", "vibration_speed"),
    ("الفريني ما يمسكش", "brake_soft"), ("تصفر مع الفرامل", "brake_noise"), ("السيارة تسخن في الزحمة", "overheating"), ("ما تبيش تولع وتكتك", "no_crank"),
    ("المكينة تدور وما تخدمش", "crank_no_start"), ("ما تسحبش في الطلعة", "power_loss"), ("ونين يزيد مع السرعة", "wheel_hum"), ("المكيف ما يخدمش", "ac_weak"),
    ("تطقطق مع المطبات", "suspension_noise"), ("صوت لما نلف المقود", "turn_click"), ("الكمبيو ينتع", "gear_problem"), ("تاكل في البنزينة هلبا", "fuel_consumption"),
    ("السيارة تطفى وحدها", "stalling"), ("الستيرسو ثقيل", "steering_heavy"), ("دخان أبيض من الشكمان", "smoke_white"), ("البطارية تفضى كل يوم", "battery_drain"),
    ("السيارة تجبد لليمين", "pulls"),
])
def test_libyan_phrases(text, symptom):
    assert engine.extract_symptoms(text)[0] == [symptom]


@pytest.mark.parametrize("text", ["السلام عليكم", "نبي نشري قطعة غيار", "ما فيش صفير", "السيارة كويسة"])
def test_no_false_symptoms(text):
    assert engine.extract_symptoms(text) == ([], [])


def test_warmed_up_is_not_overheating():
    assert engine.extract_symptoms("ترجف بعد ما تسخن") == (["vibration_idle"], [])


@pytest.mark.parametrize(("text", "flag"), [
    ("الفريني ما يمسكش", "brake_failure"), ("ريحة بنزين قوية", "fuel_leak"), ("السخانة طلعت للأحمر", "overheat"), ("لمبة الزيت الحمراء ضاوية", "oil_pressure"),
    ("ريحة حريق من جوا", "fire"), ("المقود قفل مرة وحدة", "steering_loss"), ("خبط قوي في المكينة", "engine_knock"), ("فقدت الفرامل", "brake_failure"),
])
def test_danger_blocks_purchase(text, flag):
    found = engine.analyse_text(text)
    r = engine.build_report(engine.Evidence(text, found["symptoms"], found["lights"], found["codes"], found["flags"]), CAR)
    assert flag in [s["key"] for s in r["safety"]]
    assert r["purchase_blocked"] and r["part_types"] == [] and r["urgency"] == "stop"


def test_document_example():
    """المثال الوارد في وثيقة المشروع: إلنترا وصفير عند بدء التشغيل صباحاً."""
    e = engine.Evidence("صوت صفير عند بدء التشغيل صباحاً", ["squeal_start"], answers={"when": "cold", "belt_wet": "yes", "changes": "rpm"})
    r = engine.build_report(e, CAR)
    assert [c["key"] for c in r["causes"][:3]] == ["worn_belt", "belt_tensioner", "idler_pulley"]
    assert r["part_types"][0] == "serpentine_belt" and not r["purchase_blocked"] and r["sufficiency"] == "enough"


def test_answers_change_ranking_and_explain():
    base = engine.build_report(engine.Evidence("", ["overheating"], answers={"temp_gauge": "normal"}), CAR)
    fan = engine.build_report(engine.Evidence("", ["overheating"], answers={"temp_gauge": "normal", "fan_works": "no", "coolant_level": "no"}), CAR)
    assert base["causes"][0]["key"] == "low_coolant" and fan["causes"][0]["key"] == "radiator_fan"
    assert next(c for c in fan["causes"] if c["key"] == "low_coolant")["against"]


def test_insufficient_evidence_refers_to_specialist():
    r = engine.build_report(engine.Evidence("شي غريب"), CAR)
    assert r["sufficiency"] == "insufficient" and r["purchase_blocked"] and not r["causes"]


def test_no_numeric_confidence():
    r = engine.build_report(engine.Evidence("", ["squeal_start"]), CAR)
    assert {"score", "confidence", "percent"}.isdisjoint(r["causes"][0])


def test_unknown_code_is_not_invented():
    r = engine.build_report(engine.Evidence(codes=["P1ABC"[:5]]), CAR)
    assert not r["causes"] and any("P1AB" in m for m in r["missing"])


def test_codes():
    assert find_codes("طلع P0301 و p 0420 و ٠١٧١ P٠١٧١") == ["P0301", "P0420", "P0171"]


def test_questions_end():
    e, asked = engine.Evidence("", ["overheating", "leak", "vibration_idle"]), 0
    while q := engine.next_question(e):
        e.answers[q] = "unknown"
        asked += 1
    assert asked == engine.MAX_QUESTIONS


def test_knowledge_integrity():
    refs = [c[0] for s in kb.SYMPTOMS.values() for c in s["causes"]] + [c[0] for x in kb.LIGHTS.values() for c in x[5]] + [c[0] for x in kb.OBD.values() for c in x[1]]
    assert set(refs) <= set(kb.CAUSES)
    assert set(kb.CAUSES) <= set(refs), "سبب لا يصل إليه أي عارض"
    assert {p for c in kb.CAUSES.values() for p in c[2]} <= set(kb.PART_TYPES)
    assert {p[3] for p in kb.PART_TYPES.values()} <= set(kb.CATEGORIES)
    assert set(kb.CAUSE_SPECIALTY.values()) <= set(kb.SPECIALTIES)
    for s in kb.SYMPTOMS.values():
        assert set(s["questions"]) <= set(kb.QUESTIONS) and set(s.get("flags", [])) <= set(kb.SAFETY)
        for *_, rules in s["causes"]:
            for q, a, *_ in rules:
                assert q.startswith("_") or a in dict(kb.QUESTIONS[q][1]), (q, a)
    patterns = [p for s in kb.SYMPTOMS.values() for p in s["patterns"]] + [p for g in (kb.SAFETY_PATTERNS, kb.LIGHT_PATTERNS) for ps in g.values() for p in ps]
    assert not [p for p in patterns if re.search("[أإآةى]", p)], "نمط بحروف تُوحَّد قبل المطابقة"


def tone(freq, seconds=4, amp=0.4, noise=0.0, rate=16000):
    t = np.arange(int(seconds * rate)) / rate
    x = amp * np.sin(2 * np.pi * freq * t) + noise * np.random.default_rng(1).standard_normal(len(t))
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def test_audio():
    squeal = audio.analyse_wav(tone(3200))
    assert squeal["quality"] == "ok" and squeal["band"] == "high" and abs(squeal["peak_hz"] - 3200) < 20
    assert audio.analyse_wav(tone(120))["band"] == "low"
    assert audio.analyse_wav(tone(500, amp=0.001))["quality"] == "quiet"
    assert audio.analyse_wav(tone(500, amp=5))["quality"] == "clipped"
    assert audio.analyse_wav(tone(500, amp=0, noise=0.1))["quality"] == "noisy"
    assert audio.analyse_wav(tone(500, seconds=1))["quality"] == "short"
    with pytest.raises(audio.BadAudio):
        audio.analyse_wav(b"not audio at all")
