export function formatTime12(time) {
    const [hours, minutes] = time.split(":").map(Number);
    const suffix = hours < 12 ? "am" : "pm";
    const hours12 = hours % 12 || 12;
    return hours12 + ":" + String(minutes).padStart(2, "0") + " " + suffix;
}

export function valueOrNull(inputId) {
    const value = document.getElementById(inputId).value.trim();
    return value === "" ? null : value;
}

export function toTime(mins) {                   // 570 -> "9:30"
    return Math.floor(mins / 60) + ":" + String(mins % 60).padStart(2, "0");
}

export function minutesFromTime(text) {
    const parts = text.split(":");
    return Number(parts[0]) * 60 + Number(parts[1]);
}

export function fillDropDown(id, list) {
    const dropdown = document.getElementById(id);
    dropdown.innerHTML = "";
    for (const item of list) {
        const option = document.createElement("option");
        option.textContent = item;
        dropdown.appendChild(option);
    }
}

export function fillDropDownById(id, list) {
    const dropdown = document.getElementById(id);
    dropdown.innerHTML = "";
    for (const item of list) {
        const option = document.createElement("option");
        option.textContent = item.name;
        option.value = item.id;
        dropdown.appendChild(option);
    }
}

export function moveIndicator(tabBar) {
    const active = tabBar.querySelector("button.active");
    const indicator = tabBar.querySelector(".tabIndicator");
    indicator.style.left = active.offsetLeft + "px";
    indicator.style.width = active.offsetWidth + "px";
}

export function toAppProgram(row) {
    return { ...row, start: minutesFromTime(row.start_time), end: minutesFromTime(row.end_time) };
}

export function toDbProgram(p) {
    return {
        program_parameter_id: p.program_parameter_id,
        session_id: p.session_id,
        day: p.day,
        shift_code: p.shift_code || null,
        room_id: p.room_id,
        start_time: toTime(p.start),
        end_time: toTime(p.end),
        shift_pattern_id: p.shift_pattern_id ?? null
    };
}

export function blockLabel(name, sId, start, end) {
    if (name === "Changeover") return `<b>${name}</b> | ${sId ?? ""} | ${start}-${end}`;
    return `<b>${name}</b> <br> ${sId ?? ""} <br> ${start}-${end}`;
}