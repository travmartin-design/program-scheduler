export function formatTime12(time) {
    const [hours, minutes] = time.split(":").map(Number);
    const suffix = hours < 12 ? "am" : "pm";
    const hours12 = hours % 12 || 12;
    return hours12 + ":" + String(minutes).padStart(2, "0") + " " + suffix;
}