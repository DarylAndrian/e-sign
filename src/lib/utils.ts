import { randomInt } from "node:crypto";
import { v4 as uuidv4 } from "uuid";

export function generateId(): string {
    return uuidv4();
}

const PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** Cryptographically random, unambiguous characters (no 0/O, 1/l/I). */
export function generatePassword(length = 10): string {
    let result = "";
    for (let i = 0; i < length; i++) {
        result += PASSWORD_CHARS[randomInt(PASSWORD_CHARS.length)];
    }
    return result;
}
