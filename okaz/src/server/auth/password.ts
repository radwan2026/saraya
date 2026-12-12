import bcrypt from "bcryptjs";
export const hashPassword = (pw: string) => bcrypt.hash(pw, 11);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);
// constant-time-ish dummy compare to reduce user enumeration via timing
const DUMMY = "$2a$11$CwTycUXWue0Thq9StjUM0uJ8.0QhC6lG8x7nL2Yy8rP3qT1N4j6uK";
export const dummyVerify = (pw: string) => bcrypt.compare(pw, DUMMY).catch(() => false);
