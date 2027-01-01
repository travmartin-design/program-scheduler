// IMPORTS:

import {
    formatTime12,
    valueOrNull,
    toTime,
    minutesFromTime,
    fillDropDown,
    fillDropDownById,
    moveIndicator,
    toAppProgram,
    toDbProgram,
    blockLabel
} from "./helpers.js";

// 1. SETTINGS: times are minutes since midnight
const SUPABASE_URL = "https://mpshrdynoemqkhdwaltp.supabase.co";
const SUPABASE_KEY = "sb_publishable_L3l3Yr7ZLKhJ4dRH930DQw_ujn_YAqK";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
window.db = db;

const DAY_START = 6 * 60; //6:00
const DAY_END = 23 * 60; //23:00
const PX_PER_MIN = 1.5; // 1 minute = 1 pxel, so 1 hour = 60 px
const SLOT_MINS = 15;
let rooms = [];   // filled from rooms.csv by the Open button
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const menu = document.getElementById('blockMenu');

const TABLE_COLUMNS = [
    { key: "id", label: "ID" },
    { key: "session_id", label: "Session" },
    { key: "day", label: "Day" },
    { key: "shift_code", label: "Shift Code" },
    { key: "program_parameter_id", label: "Program" },
    { key: "room_id", label: "Room" },
    { key: "start", label: "Start" },
    { key: "end", label: "End" }

];

const STAFF_COLUMNS = [
    { key: "name", label: "Name" },
    { key: "employee_number", label: "Employee #" },
    { key: "email_work", label: "Work email" },
    { key: "email_personal", label: "Personal email" },
    { key: "phone", label: "Phone" },
    { key: "active", label: "Active" }
];

const SHIFT_PATTERN_COLUMNS = [
    { key: "session_id", label: "Session" },
    { key: "portfolio_id", label: "Portfolio" },
    { key: "shift_code", label: "Code" },
    { key: "days", label: "Days" },
    { key: "start_date", label: "Start Date" },
    { key: "end_date", label: "End Date" },
    { key: "start_time", label: "Start Time" },
    { key: "end_time", label: "End Time" },
    { key: "description", label: "Description" },
    { key: "edit", label: "" }
];

const gridTab = document.querySelector("#gridTab");
const tableTab = document.querySelector("#tableTab");
const gridView = document.querySelector("#gridView");
const tableView = document.querySelector("#tableView");
const logoutButton = document.querySelector('#logoutButton');

// 2. DEFINITIONS: variables that we need to define here to be used elsewhere.

let sessions = [];
let programs = [];
let programParameters = [];
let portfolios = [];

let currentDay = "Mon";
let menuProgram = null;
let editingId = null;
let menuRoom = null;
let menuTime = null;
let menuSession = null;
let selectedIds = new Set();
let sortLevels = [
    { column: "session_id", ascending: true },
    { column: "day", ascending: true },
    { column: "start", ascending: true }
]; // e.g. [{column: "room", ascending: true}]
let copySource = null;
let canEdit = false;
let selectedDay = DAYS[0];

let staff = [];
let editingStaffId = null;
let shiftPatterns = [];
let editingShiftPatternId = null;
let selectedProgramIds = new Set();
let pendingContainerProgramIds = [];
let shiftPatternCodes = [];

let jobCodes = [];
let patternPositions = [];


// 3. HELPERS



function showTab(tab) {
    document.getElementById("programsView").hidden = tab !== "programs";
    document.getElementById("staffingView").hidden = tab !== "staffing";
    document.getElementById("programsTab").classList.toggle("active", tab === "programs");
    document.getElementById("staffingTab").classList.toggle("active", tab === "staffing");
    moveIndicator(document.getElementById("viewTabs"));
    if (tab === "staffing") {

        moveIndicator(document.getElementById("staffingTabs"));
        loadStaff();
    }
}

function showProgramView(view) {
    document.getElementById("gridViewButton").classList.toggle("active", view === "grid");
    document.getElementById("tableViewButton").classList.toggle("active", view === "table");
    moveIndicator(document.getElementById("programViewSwitch"));


    document.getElementById("gridView").hidden = view !== "grid";
    document.getElementById("tableView").hidden = view !== "table";
    document.getElementById("dayTabs").hidden = view !== "grid";
    document.getElementById("tableTools").hidden = view !== "table";

}

function showStaffingView(view) {
    document.getElementById("staffView").hidden = view !== "staff";
    document.getElementById("patternsView").hidden = view !== "patterns";
    document.getElementById("assignmentsView").hidden = view !== "assignments";
    document.getElementById("staffTab").classList.toggle("active", view === "staff");
    document.getElementById("patternsTab").classList.toggle("active", view === "patterns");
    document.getElementById("assignmentsTab").classList.toggle("active", view === "assignments");
    document.getElementById("addStaffButton").hidden = view !== "staff";
    document.getElementById("addShiftPatternButton").hidden = view !== "patterns";
    document.getElementById("patternsSessionLabel").hidden = view !== "patterns";
    moveIndicator(document.getElementById("staffingTabs"));
    if (view === "patterns") loadShiftPatterns();
}

async function updateProgram(id, changes) {
    const { error } = await db.from("programs").update(changes).eq("id", id);
    if (error) alert("Save failed: " + error.message);
}

async function insertProgram(row) {
    const { data, error } = await db.from("programs").insert(row).select().single();
    if (error) { alert("Add failed: " + error.message); return null; }
    return data;
}

async function deleteProgram(id) {
    const { error } = await db.from("programs").delete().eq("id", id);
    if (error) alert("Delete failed :" + error.message);
}

async function checkLogin() {
    const { data } = await db.auth.getSession();
    if (!data.session) document.getElementById("loginDialog").showModal();
    else loadFromDatabase();
}

function makeColumn(title) {              // a column with a header and hour lines
    const col = document.createElement("div");
    col.className = "col";
    col.innerHTML = `<div class="head">${title}</div>`;
    const body = document.createElement("div");
    body.className = "body";
    body.style.height = (DAY_END - DAY_START) * PX_PER_MIN + "px";
    for (let t = DAY_START; t < DAY_END; t += SLOT_MINS) {
        const line = document.createElement("div");
        line.className = "hour";
        line.style.top = (t - DAY_START) * PX_PER_MIN + "px";
        body.appendChild(line);
    }
    col.appendChild(body);
    return { col, body };
};

function colourFor(p) {
    return programParameterLookup(p).portfolios.colour;
}

function programParameterLookup(p) {
    return programParameters.find(row => row.id === p.program_parameter_id);
}

function shiftCodeFor(p) {
    return shiftPatternCodes.find(row => row.id === p.shift_pattern_id)?.shift_code ?? p.shift_code;
}

function openEditForm(p) {
    if (!canEdit) return;
    document.getElementById("addProgram").value = programParameterLookup(p).name;
    document.getElementById("addDay").value = p.day;
    document.getElementById("addShiftId").value = p.shift_code ?? "";
    document.getElementById("addStartTime").value = toTime(p.start).padStart(5, "0");
    document.getElementById("addEndTime").value = toTime(p.end).padStart(5, "0");
    document.getElementById("addRoom").value = p.room_id;
    document.getElementById("addSession").value = p.session_id;
    document.getElementById("addShiftPattern").value = p.shift_pattern_id ?? "";
    editingId = p.id;
    document.getElementById("addProgramDialogTitle").textContent = "Edit Program";
    document.getElementById("addProgramDialog").showModal();
}

function openAddForm(room, startTime, day, session) {
    if (!canEdit) return;
    document.getElementById("addProgram").value = "";
    document.getElementById("addShiftId").value = "";
    document.getElementById("addStartTime").value = "";
    document.getElementById("addEndTime").value = "";
    document.getElementById("addDay").value = "";
    document.getElementById("addRoom").value = "";
    document.getElementById("addSession").value = "";
    document.getElementById("addShiftPattern").value = "";
    if (room) document.getElementById("addRoom").value = room.id;
    if (day) document.getElementById("addDay").value = day;
    if (startTime) {
        document.getElementById("addStartTime").value = toTime(startTime).padStart(5, "0");
        document.getElementById("addEndTime").value = toTime(startTime + 60).padStart(5, "0");
    }
    if (session) document.getElementById("addSession").value = session;
    document.getElementById("addProgramDialogTitle").textContent = "Add Program";
    document.getElementById("addProgramDialog").showModal();
}

function showMenu(e) {
    document.getElementById("menuCreateContainer").disabled = selectedProgramIds.size === 0;
    menu.style.left = e.clientX + "px";
    menu.style.display = "block";
    let top = e.clientY;
    if (top + menu.offsetHeight > window.innerHeight) { top = e.clientY - menu.offsetHeight };
    menu.style.top = top + "px";
}

function timeAtClickPosition(e, body) {
    const y = e.clientY - body.getBoundingClientRect().top;
    const time = Math.floor(y / PX_PER_MIN / SLOT_MINS) * SLOT_MINS + DAY_START;
    return time;
}

function compareByLevels(a, b) {
    for (const level of sortLevels) {
        const result = compareValues(a[level.column], b[level.column], level.column);
        if (result !== 0) {
            return level.ascending ? result : -result;
        }
    }
    return 0;
}

function compareValues(x, y, column) {
    if (column === "day") {
        return DAYS.indexOf(x) - DAYS.indexOf(y);
    }
    if (typeof x === "number" && typeof y === "number") {
        return x - y;
    }
    return String(x).localeCompare(String(y));
}

function makeSortRow(level) {
    const row = document.createElement("div");
    row.className = "sortRow";
    const columnSelect = document.createElement("select");
    for (const column of TABLE_COLUMNS) {
        const option = document.createElement("option");
        option.value = column.key;
        option.textContent = column.label;
        columnSelect.appendChild(option);
    }
    columnSelect.value = level.column;
    row.appendChild(columnSelect);
    const directionSelect = document.createElement("select");
    for (const direction of ["Ascending", "Descending"]) {
        const option = document.createElement("option");
        option.textContent = direction;
        directionSelect.appendChild(option);
    }
    directionSelect.value = level.ascending ? "Ascending" : "Descending";
    row.appendChild(directionSelect);
    const removeButton = document.createElement("button");
    removeButton.textContent = "✕";
    removeButton.className = "quiet";
    removeButton.title = "Remove this level";
    removeButton.addEventListener("click", () => {
        row.remove();
    });
    row.appendChild(removeButton);
    return row;
}

async function addChangeoverDirection(minutes, direction) {
    menu.style.display = "none";
    const changeoverParameter = programParameters.find(row => row.name === "Changeover");
    if (!changeoverParameter) { alert("No 'Changeover' program found"); return; }

    let changeoverStartTime;
    switch (direction) {
        case "above":
            changeoverStartTime = menuProgram.start - minutes;
            break;
        case "below":
            changeoverStartTime = menuProgram.end;
            break;
    }
    if (changeoverStartTime === undefined) return;

    const newRow = {
        program_parameter_id: changeoverParameter.id, session_id: menuProgram.session_id, day: menuProgram.day,
        shift_code: menuProgram.shift_code, room_id: menuProgram.room_id, start_time: toTime(changeoverStartTime),
        end_time: toTime(changeoverStartTime + minutes)
    };
    const savedProgram = await insertProgram(newRow);
    if (!savedProgram) return;
    programs.push(toAppProgram(savedProgram));

    renderGrid();

}

async function loadFromDatabase() {

    const { data: sessionData } = await db.auth.getSession();
    const role = sessionData.session?.user.app_metadata.role;
    canEdit = role === "editor";

    document.getElementById("addBlock").hidden = !canEdit;
    document.getElementById("copyForExcel").hidden = !canEdit;
    document.getElementById("staffingTab").hidden = !canEdit;
    document.getElementById("logoutButton").hidden = !sessionData.session;
    document.getElementById("loginOpenButton").hidden = !!sessionData.session;

    const { data: dbRooms, error: errorRooms } = await db.from("rooms").select("*").order("sort_order");
    if (errorRooms) { alert("Loading rooms failed: " + errorRooms.message); return; }

    const { data: dbSessions, error: errorSessions } = await db.from("sessions").select("*").order("start_date");
    if (errorSessions) { alert("Loading sessions failed: " + errorSessions.message); return; }

    const { data: portfoliosData, error: errorPortfolios } = await db.from("portfolios").select("*").order("name");
    if (errorPortfolios) {
        alert("Could not load portfolios: " + errorPortfolios.message);
        return;
    }
    portfolios = portfoliosData;

    const { data: dbProgramParameters, error: errorProgramParameters } = await db.from("program_parameters").select("*, portfolios(name, code, colour)");
    if (errorProgramParameters) { alert("Loading program parameters failed: " + errorProgramParameters.message); return; }

    const { data: dbPrograms, error: errorPrograms } = await db.from("programs").select("*").order("id");
    if (errorPrograms) { alert("Loading programs failed: " + errorPrograms.message); return; }

    const { data: dbShiftPatternCodes, error: errorShiftPatternCodes } = await db
        .from("dim_shift_patterns")
        .select("id, shift_code");
    if (errorShiftPatternCodes) { alert("Loading shift codes failed: " + errorShiftPatternCodes.message); return; }
    shiftPatternCodes = dbShiftPatternCodes;

    const dbProgramsConverted = dbPrograms.map(row => toAppProgram(row));

    rooms = dbRooms;
    sessions = dbSessions;
    programParameters = dbProgramParameters;
    programs = dbProgramsConverted;
    fillDropDownById("gridViewSession", sessions);
    fillDropDownById("addRoom", rooms);
    fillDropDownById("addSession", sessions);
    fillDropDown("programList", programParameters.map(row => row.name).sort());
    fillDropDownById("shiftPatternSession", sessions);

    const patternsSession = document.getElementById("patternsSession");
    patternsSession.innerHTML = "";
    patternsSession.add(new Option("All sessions", ""));
    for (const session of sessions) patternsSession.add(new Option(session.name, session.id));
    patternsSession.value = document.getElementById("gridViewSession").value;

    const shiftPatternPortfolio = document.getElementById("shiftPatternPortfolio");
    shiftPatternPortfolio.innerHTML = "";
    shiftPatternPortfolio.add(new Option("(no portfolio)", ""));
    for (const portfolio of portfolios) shiftPatternPortfolio.add(new Option(portfolio.name, portfolio.id));

    if (canEdit) {
        await loadShiftPatterns();
        await loadJobCodes();
    }

    document.getElementById("shiftPatternSession").prepend(new Option("(no session)", ""));
    renderShiftPatternDays();

    renderDayTabs();
    renderGrid();
    document.getElementById("loadingMessage").hidden = true;
    document.getElementById("appContent").hidden = false;
    showProgramView("grid");
    moveIndicator(document.getElementById("dayTabs"));
    moveIndicator(document.getElementById("viewTabs"));
}

async function loadStaff() {
    const { data: dbStaff, error: errorStaff } = await db
        .from("dim_staff")
        .select("*")
        .order("last_name")
        .order("first_name");
    if (errorStaff) {
        alert("Could not load staff: " + errorStaff.message);
        return;
    }
    staff = dbStaff;
    renderStaff();
}

async function reloadPrograms() {
    const { data: dbPrograms, error: errorPrograms } = await db.from("programs").select("*").order("id");
    if (errorPrograms) { alert("Refreshing programs failed: " + errorPrograms.message); return; }
    programs = dbPrograms.map(row => toAppProgram(row));
    renderTable();
    renderGrid();
}

async function loadShiftPatterns() {
    const { data: dbShiftPatterns, error: errorShiftPatterns } = await db
        .from("dim_shift_patterns")
        .select("*")
        .order("shift_code");
    if (errorShiftPatterns) {
        alert("Could not load shift patterns: " + errorShiftPatterns.message);
        return;
    }
    shiftPatterns = dbShiftPatterns;
    shiftPatternCodes = shiftPatterns;
    renderShiftPatterns();
    fillShiftPatternDropDown();
}

async function loadJobCodes() {
    const { data, error } = await db.from("ref_job_codes").select("*").order("title");
    if (error) {
        alert("Could not load job codes: " + error.message);
        return;
    }
    jobCodes = data;

}

async function loadPatternPositions(shiftPatternId) {
    const { data, error } = await db.from("dim_pattern_positions").select("*").eq("shift_pattern_id", shiftPatternId).order("id");
    if (error) {
        alert("Could not load positions: " + error.message);
        return;
    }
    patternPositions = data;
    renderPatternPositions();
}

async function addPatternPosition(positionValues) {
    const { error } = await db.from("dim_pattern_positions").insert({ ...positionValues, shift_pattern_id: editingShiftPatternId });
    if (error) {
        alert("Could not add position: " + error.message);
        return;
    }
    await loadPatternPositions(editingShiftPatternId);
}

async function updatePatternPosition(positionId, changedValues) {
    const { error } = await db.from("dim_pattern_positions").update(changedValues).eq("id", positionId);
    if (error) {
        alert("Could not save position: " + error.message);
        await loadPatternPositions(editingShiftPatternId);
    }
}

async function removePatternPosition(positionId) {
    const { error } = await db.from("dim_pattern_positions").delete().eq("id", positionId);
    if (error) {
        alert("Could not remove position: " + error.message);
        return;
    }
    await loadPatternPositions(editingShiftPatternId);
}

function openStaffDialog(staffMember) {
    editingStaffId = staffMember?.id ?? null;
    document.querySelector("#staffDialog h3").textContent = staffMember ? "Edit staff" : "Add staff";
    document.getElementById("staffFirstName").value = staffMember?.first_name ?? "";
    document.getElementById("staffLastName").value = staffMember?.last_name ?? "";
    document.getElementById("staffEmployeeNumber").value = staffMember?.employee_number ?? "";
    document.getElementById("staffEmailWork").value = staffMember?.email_work ?? "";
    document.getElementById("staffEmailPersonal").value = staffMember?.email_personal ?? "";
    document.getElementById("staffPhone").value = staffMember?.phone ?? "";
    document.getElementById("staffActive").checked = staffMember?.active ?? true;
    document.getElementById("staffDialog").showModal();
}

function openShiftPatternDialog(shiftPattern) {
    pendingContainerProgramIds = [];
    editingShiftPatternId = shiftPattern?.id ?? null;
    document.getElementById("shiftPatternSaveStatus").textContent = "";
    document.querySelector("#shiftPatternDialog h3").textContent = shiftPattern ? "Edit shift pattern" : "Add shift pattern";
    document.getElementById("shiftPatternType").value = shiftPattern?.pattern_type ?? "fixed";
    document.getElementById("shiftPatternCode").value = shiftPattern?.shift_code ?? "";
    document.getElementById("shiftPatternDescription").value = shiftPattern?.description ?? "";
    document.getElementById("shiftPatternSession").value = shiftPattern?.session_id ?? "";
    document.getElementById("shiftPatternPortfolio").value = shiftPattern?.portfolio_id ?? "";
    document.getElementById("shiftPatternStartDate").value = shiftPattern?.start_date ?? "";
    document.getElementById("shiftPatternEndDate").value = shiftPattern?.end_date ?? "";
    document.getElementById("shiftPatternStartTime").value = shiftPattern?.start_time?.slice(0, 5) ?? "";
    document.getElementById("shiftPatternEndTime").value = shiftPattern?.end_time?.slice(0, 5) ?? "";
    for (const checkbox of document.querySelectorAll("#shiftPatternDays input")) {
        checkbox.checked = shiftPattern?.days?.includes(checkbox.value) ?? false;
    }
    showShiftPatternTypeFields();
    document.getElementById("shiftPatternPositionsSection").hidden = !shiftPattern;
    if (shiftPattern) loadPatternPositions(shiftPattern.id);
    document.getElementById("shiftPatternDialog").showModal();
}

function showShiftPatternTypeFields() {
    const isFixed = document.getElementById("shiftPatternType").value === "fixed";
    document.getElementById("shiftPatternFixedFields").hidden = !isFixed;
}

function fillShiftPatternDropDown() {
    const containerPatterns = shiftPatterns
        .filter(shiftPattern => shiftPattern.pattern_type === "container")
        .map(shiftPattern => ({ id: shiftPattern.id, name: shiftPattern.shift_code }));
    fillDropDownById("addShiftPattern", containerPatterns);
    document.getElementById("addShiftPattern").prepend(new Option("(none)", ""));
}

// 4. RENDERERS



function renderGrid() {
    const grid = document.getElementById("grid");
    grid.innerHTML = "";

    const timeColumnStart = makeColumn("Start");
    timeColumnStart.col.classList.add("times");
    timeColumnStart.body.querySelectorAll(".hour").forEach((line, i) => {
        line.textContent = toTime(DAY_START + (i * SLOT_MINS));
    });
    grid.appendChild(timeColumnStart.col);

    const timeColumnEnd = makeColumn("End");
    timeColumnEnd.col.classList.add("times");
    timeColumnEnd.body.querySelectorAll(".hour").forEach((line, i) => {
        line.textContent = toTime(DAY_START + SLOT_MINS + (i * SLOT_MINS));
    });
    grid.appendChild(timeColumnEnd.col);

    for (const room of rooms) {
        const roomPrograms = programs.filter(p => p.room_id === room.id && p.day === selectedDay && p.session_id === Number(document.getElementById("gridViewSession").value));
        const roomColumn = makeColumn(room.name);

        roomColumn.body.addEventListener("contextmenu", (e) => {
            if (!canEdit) return;
            e.preventDefault();
            const time = timeAtClickPosition(e, roomColumn.body);
            document.getElementById("menuAdd").disabled = false;
            document.getElementById("menuChangeoverBelow15").disabled = true;
            document.getElementById("menuChangeoverBelow30").disabled = true;
            document.getElementById("menuChangeoverAbove15").disabled = true;
            document.getElementById("menuChangeoverAbove30").disabled = true;
            document.getElementById("menuEdit").disabled = true;
            document.getElementById("menuDelete").disabled = true;
            menuRoom = room;
            menuTime = time;

            e.stopPropagation();
            showMenu(e);

        });

        roomColumn.body.addEventListener("dblclick", (e) => {
            if (!canEdit) return;
            const time = timeAtClickPosition(e, roomColumn.body);
            const session = document.getElementById("gridViewSession").value;
            openAddForm(room, time, selectedDay, session);
        })

        roomColumn.body.addEventListener("pointermove", (e) => {
            if (!canEdit) return;
            const tip = document.getElementById("timeTip");
            if (!e.ctrlKey) { tip.style.display = "none"; return; }
            const time = timeAtClickPosition(e, roomColumn.body);
            tip.textContent = toTime(time);
            tip.style.left = e.clientX - 2 + "px";
            tip.style.top = e.clientY - 2 + "px";
            tip.style.display = "block";
        });

        for (const p of roomPrograms) {
            const block = document.createElement("div");
            block.style.background = colourFor(p);
            block.className = "block";
            if (selectedProgramIds.has(p.id)) block.classList.add("selected");
            block.innerHTML = blockLabel(programParameterLookup(p).name, shiftCodeFor(p), toTime(p.start), toTime(p.end));
            block.style.top = (p.start - DAY_START) * PX_PER_MIN + "px";
            block.style.height = (p.end - p.start) * PX_PER_MIN + "px";
            let startY = null;

            block.addEventListener("pointerdown", (e) => {
                if (!canEdit) return;
                if (e.button !== 0) return;
                if (e.ctrlKey || e.metaKey) {
                    if (selectedProgramIds.has(p.id)) selectedProgramIds.delete(p.id);
                    else selectedProgramIds.add(p.id);
                    block.classList.toggle("selected", selectedProgramIds.has(p.id));
                    return;
                }
                block.style.background = "#6b93e4";
                startY = e.clientY;
                block.setPointerCapture(e.pointerId);
                //block.textContent = e.clientY - startY;
            });

            block.addEventListener("pointermove", (e) => {
                if (!canEdit) return;
                if (startY === null) return;
                const minutesMoved = (e.clientY - startY) / PX_PER_MIN;
                const snapped = Math.round(minutesMoved / SLOT_MINS) * SLOT_MINS;
                if (snapped !== 0) { block.style.background = "orange" } else { block.style.background = "#6b93e4" };
                block.innerHTML = blockLabel(programParameterLookup(p).name, shiftCodeFor(p), toTime(p.start + snapped), toTime(p.end + snapped));
                block.style.top = (p.start + snapped - DAY_START) * PX_PER_MIN + "px";
            });

            block.addEventListener("pointerup", (e) => {
                if (startY === null) return;
                if (!canEdit) return;
                const minutesMoved = (e.clientY - startY) / PX_PER_MIN;
                const snapped = Math.round(minutesMoved / SLOT_MINS) * SLOT_MINS;
                if (snapped === 0) {
                    startY = null;
                    block.style.background = colourFor(p);

                    selectedProgramIds.clear();
                    selectedProgramIds.add(p.id);
                    for (const selectedBlock of document.querySelectorAll(".block.selected")) {
                        selectedBlock.classList.remove("selected");
                    }
                    block.classList.add("selected");
                    return;
                }
                p.start = p.start + snapped;
                p.end = p.end + snapped;

                renderGrid();
                updateProgram(p.id, { start_time: toTime(p.start), end_time: toTime(p.end) });
            });

            block.addEventListener("dblclick", (e) => {
                if (!canEdit) return;
                e.stopPropagation();
                openEditForm(p);
            });

            block.addEventListener("contextmenu", (e) => {
                if (!canEdit) return;
                menuProgram = p;
                document.getElementById("menuAdd").disabled = true;
                document.getElementById("menuChangeoverBelow15").disabled = false;
                document.getElementById("menuChangeoverBelow30").disabled = false;
                document.getElementById("menuChangeoverAbove15").disabled = false;
                document.getElementById("menuChangeoverAbove30").disabled = false;
                document.getElementById("menuEdit").disabled = false;
                document.getElementById("menuDelete").disabled = false;
                e.preventDefault();
                e.stopPropagation();
                showMenu(e);


            });

            roomColumn.body.appendChild(block);
        }
        grid.appendChild(roomColumn.col);
    }
    renderTable();
}

function renderTable() {
    const programTable = document.getElementById("programTable");
    programTable.innerHTML = "";
    const table = document.createElement("table");
    const headerRow = document.createElement("tr");
    for (const column of TABLE_COLUMNS) {
        const th = document.createElement("th");
        th.textContent = column.label;
        headerRow.appendChild(th);
    }



    if (canEdit) {
        const editHeader = document.createElement("th");
        editHeader.textContent = "Actions";
        headerRow.appendChild(editHeader);
    }

    table.appendChild(headerRow);

    const selectedSessionId = Number(document.getElementById("gridViewSession").value);
    const displayPrograms = programs.filter(p => p.session_id === selectedSessionId);
    displayPrograms.sort(compareByLevels);

    for (const p of displayPrograms) {
        const row = document.createElement("tr");
        for (const column of TABLE_COLUMNS) {
            const header = column.key;
            const td = document.createElement("td");
            switch (header) {
                case "shift_code":
                    td.textContent = shiftCodeFor(p) ?? "";
                    break;
                case "room_id":
                    td.textContent = rooms.find(room => room.id === p.room_id)?.name ?? "";
                    break;
                case "session_id":
                    td.textContent = sessions.find(session => session.id === p.session_id)?.name ?? "";
                    break;
                case "program_parameter_id":
                    td.textContent = programParameterLookup(p)?.name ?? "";
                    break;
                case "start":
                case "end":
                    td.textContent = formatTime12(toTime(p[header]));
                    break;
                default:
                    td.textContent = p[header] ?? "";
            }

            row.appendChild(td);
        }

        if (canEdit) {
            const editCell = document.createElement("td");
            const editButton = document.createElement("button");
            editButton.className = "quiet rowButton";
            editButton.title = "Edit program";
            editButton.setAttribute("aria-label", "Edit program");
            editButton.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>`;
            editButton.addEventListener("click", () => openEditForm(p));
            editCell.appendChild(editButton);
            row.appendChild(editCell);
        }
        table.appendChild(row);
    }

    programTable.appendChild(table);

}

function renderSortRows() {
    const sortRows = document.getElementById("sortRows");
    sortRows.innerHTML = "";
    for (const level of sortLevels) {
        sortRows.appendChild(makeSortRow(level));
    }
}

function renderDayTabs() {
    const dayTabs = document.getElementById("dayTabs");
    dayTabs.innerHTML = "";

    for (const day of DAYS) {
        const button = document.createElement("button");
        button.textContent = day;
        button.classList.toggle("active", day === selectedDay);
        button.addEventListener("click", () => {
            selectedDay = day;
            for (const b of dayTabs.querySelectorAll("button")) {
                b.classList.toggle("active", b === button);
            }
            moveIndicator(dayTabs);
            renderGrid();
        });
        dayTabs.appendChild(button);
    }

    const indicator = document.createElement("span");
    indicator.className = "tabIndicator";
    dayTabs.appendChild(indicator);
}

function renderStaff() {
    const table = document.createElement("table");

    const headerRow = table.insertRow();
    for (const column of STAFF_COLUMNS) {
        const th = document.createElement("th");
        th.textContent = column.label;
        headerRow.appendChild(th);
    }

    for (const staffMember of staff) {
        const row = table.insertRow();
        row.classList.add("staffRow");
        row.addEventListener("click", () => openStaffDialog(staffMember));
        for (const column of STAFF_COLUMNS) {
            const td = row.insertCell();
            if (column.key === "name") {
                td.textContent = staffMember.first_name + " " + staffMember.last_name;
            } else if (column.key === "active") {
                td.textContent = staffMember.active ? "✓" : "";
            } else {
                td.textContent = staffMember[column.key] ?? "";
            }
        }
    }

    document.getElementById("staffTable").replaceChildren(table);
}

function renderShiftPatterns() {
    const table = document.createElement("table");

    const headerRow = table.insertRow();
    for (const column of SHIFT_PATTERN_COLUMNS) {
        const th = document.createElement("th");
        th.textContent = column.label;
        headerRow.appendChild(th);
    }

    const selectedSessionValue = document.getElementById("patternsSession").value;
    const displayShiftPatterns = selectedSessionValue === ""
        ? shiftPatterns
        : shiftPatterns.filter(shiftPattern => shiftPattern.session_id === Number(selectedSessionValue));

    for (const shiftPattern of displayShiftPatterns) {
        const row = table.insertRow();
        for (const column of SHIFT_PATTERN_COLUMNS) {
            const td = row.insertCell();
            switch (column.key) {
                case "session_id":
                    td.textContent = sessions.find(session => session.id === shiftPattern.session_id)?.name ?? "";
                    break;
                case "portfolio_id":
                    td.textContent = portfolios.find(portfolio => portfolio.id === shiftPattern.portfolio_id)?.name ?? "";
                    break;
                case "days":
                    td.textContent = shiftPattern.days?.join(", ") ?? "";
                    break;
                case "start_time":
                case "end_time":
                    td.textContent = shiftPattern[column.key] ? formatTime12(shiftPattern[column.key]) : "";
                    break;
                case "edit": {
                    const editButton = document.createElement("button");
                    editButton.className = "quiet rowButton";
                    editButton.title = "Edit shift pattern";
                    editButton.setAttribute("aria-label", "Edit shift pattern");
                    editButton.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>`;
                    editButton.addEventListener("click", () => openShiftPatternDialog(shiftPattern));
                    td.appendChild(editButton);
                    break;
                }
                default:
                    td.textContent = shiftPattern[column.key] ?? "";
            }
        }
    }

    document.getElementById("shiftPatternsTable").replaceChildren(table);
}

function renderShiftPatternDays() {
    const daysBox = document.getElementById("shiftPatternDays");
    daysBox.innerHTML = "";
    for (const day of DAYS) {
        const label = document.createElement("label");
        label.innerHTML = `<input type="checkbox" value="${day}"> ${day}`;
        daysBox.appendChild(label);
    }
}

function renderPatternPositions() {
    const positionsBox = document.getElementById("shiftPatternPositions");
    positionsBox.innerHTML = "";

    if (patternPositions.length > 0) {
        const headerRow = document.createElement("div");
        headerRow.className = "positionRow positionHeader";
        for (const heading of ["Job code", "Start", "End", "Notes", "", ""]) {
            const headingCell = document.createElement("span");
            headingCell.textContent = heading;
            headerRow.appendChild(headingCell);
        }
        positionsBox.appendChild(headerRow);
    }

    for (const position of patternPositions) {
        const row = document.createElement("div");
        row.className = "positionRow";

        const jobCodeSelect = document.createElement("select");
        for (const jobCode of jobCodes) jobCodeSelect.add(new Option(jobCode.title, jobCode.id));
        jobCodeSelect.value = position.job_code_id;

        const startTimeInput = document.createElement("input");
        startTimeInput.type = "time";
        startTimeInput.value = position.start_time?.slice(0, 5) ?? "";

        const endTimeInput = document.createElement("input");
        endTimeInput.type = "time";
        endTimeInput.value = position.end_time?.slice(0, 5) ?? "";

        const notesInput = document.createElement("input");
        notesInput.placeholder = "Notes";
        notesInput.value = position.notes ?? "";

        const duplicateButton = document.createElement("button");
        duplicateButton.type = "button";
        duplicateButton.className = "quiet";
        duplicateButton.title = "Duplicate position";
        duplicateButton.setAttribute("aria-label", "Duplicate position");
        duplicateButton.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>`;
        duplicateButton.addEventListener("click", () => addPatternPosition({
            job_code_id: position.job_code_id,
            start_time: position.start_time,
            end_time: position.end_time,
            notes: position.notes
        }));

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "quiet";
        removeButton.textContent = "✕";
        removeButton.title = "Remove position";
        removeButton.className = "quiet removePosition";

        jobCodeSelect.addEventListener("change", () => {
            updatePatternPosition(position.id, { job_code_id: Number(jobCodeSelect.value) });
        });

        const savePositionTimes = () => {
            const startTime = startTimeInput.value || null;
            const endTime = endTimeInput.value || null;
            if ((startTime === null) !== (endTime === null)) return;
            updatePatternPosition(position.id, { start_time: startTime, end_time: endTime });
        };
        startTimeInput.addEventListener("change", savePositionTimes);
        endTimeInput.addEventListener("change", savePositionTimes);

        notesInput.addEventListener("change", () => {
            updatePatternPosition(position.id, { notes: notesInput.value.trim() || null });
        });

        removeButton.addEventListener("click", () => removePatternPosition(position.id));

        row.append(jobCodeSelect, startTimeInput, endTimeInput, notesInput, duplicateButton, removeButton);
        positionsBox.appendChild(row);
    }
}

// 5. LISTENERS

logoutButton.addEventListener("click", async () => {
    await db.auth.signOut();
    location.reload();
});

document.getElementById("addBlock").addEventListener("click", () => {
    if (!canEdit) return;
    openAddForm();
});

document.getElementById("cancelAdd").addEventListener("click", () => {
    document.getElementById("addProgramDialog").close();
});

document.getElementById("saveAdd").addEventListener("click", async () => {
    const name = document.getElementById("addProgram").value;
    const parameter = programParameters.find(row => row.name === name);
    if (!parameter) { alert("Unknown program: " + name); return; }
    const day = document.getElementById("addDay").value;
    const sId = document.getElementById("addShiftId").value;
    const start = minutesFromTime(document.getElementById("addStartTime").value);
    const end = minutesFromTime(document.getElementById("addEndTime").value);
    const room = Number(document.getElementById("addRoom").value);
    const session = Number(document.getElementById("addSession").value);
    const shiftPatternValue = document.getElementById("addShiftPattern").value;
    const shiftPatternId = shiftPatternValue === "" ? null : Number(shiftPatternValue);


    if (editingId === null) {
        const newRow = {
            program_parameter_id: parameter.id, session_id: session, day: day, shift_code: sId,
            room_id: room, start_time: toTime(start), end_time: toTime(end), shift_pattern_id: shiftPatternId
        };
        const savedProgram = await insertProgram(newRow);
        if (!savedProgram) return;
        programs.push(toAppProgram(savedProgram));
    }
    else {
        const p = programs.find(prog => prog.id === editingId);
        p.program_parameter_id = parameter.id;
        p.session_id = session;
        p.day = day;
        p.shift_code = sId;
        p.start = start;
        p.end = end;
        p.room_id = room;
        p.shift_pattern_id = shiftPatternId;
        updateProgram(p.id, toDbProgram(p));

    }
    editingId = null;
    document.getElementById("addProgramDialog").close();
    renderGrid();
    renderTable();
});

document.getElementById("gridViewSession").addEventListener("change", () => {
    renderGrid();
    renderTable();
});

document.getElementById("menuAdd").addEventListener("click", () => {
    menu.style.display = "none";
    openAddForm(menuRoom, menuTime, selectedDay, document.getElementById("gridViewSession").value);
})

document.getElementById("menuCreateContainer").addEventListener("click", () => {
    menu.style.display = "none";
    const selectedPrograms = programs.filter(p => selectedProgramIds.has(p.id));

    const selectedDays = new Set(selectedPrograms.map(p => p.day));
    const selectedSessionIds = new Set(selectedPrograms.map(p => p.session_id));
    if (selectedDays.size > 1 || selectedSessionIds.size > 1) {
        alert("A container's blocks must all be on the same day and in the same session.");
        return;
    }

    openShiftPatternDialog();
    pendingContainerProgramIds = [...selectedProgramIds];
    document.getElementById("shiftPatternType").value = "container";
    document.getElementById("shiftPatternSession").value = selectedPrograms[0].session_id;
    showShiftPatternTypeFields();
});

document.getElementById("menuChangeoverAbove15").addEventListener("click", () => {
    addChangeoverDirection(15, "above");
})

document.getElementById("menuChangeoverAbove30").addEventListener("click", () => {
    addChangeoverDirection(30, "above");
})

document.getElementById("menuChangeoverBelow15").addEventListener("click", () => {
    addChangeoverDirection(15, "below");
})

document.getElementById("menuChangeoverBelow30").addEventListener("click", () => {
    addChangeoverDirection(30, "below");
})

document.getElementById("menuEdit").addEventListener("click", () => {
    menu.style.display = "none";
    openEditForm(menuProgram);
})

document.getElementById("menuDelete").addEventListener("click", () => {
    menu.style.display = "none";
    if (!confirm("Delete " + programParameterLookup(menuProgram).name + "?")) return;
    const index = programs.indexOf(menuProgram);
    if (index === -1) { return }
    programs.splice(index, 1);
    deleteProgram(menuProgram.id);
    renderGrid();
})

document.addEventListener("click", () => {
    fillDropDownById
    menu.style.display = "none";
});

document.addEventListener("contextmenu", () => {
    menu.style.display = "none";
})

document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;

    if (menu.style.display === "block") {
        menu.style.display = "none";
        return;
    }

    if (document.querySelector("dialog[open]")) return;
    if (selectedProgramIds.size === 0) return;
    selectedProgramIds.clear();
    renderGrid();
});

document.getElementById("openSort").addEventListener("click", () => {
    renderSortRows();
    document.getElementById("sortDialog").showModal();
});

document.getElementById("cancelSort").addEventListener("click", () => {
    document.getElementById("sortDialog").close();
});

document.getElementById("applySort").addEventListener("click", () => {
    const newLevels = [];
    for (const row of document.getElementById("sortRows").children) {
        const selects = row.querySelectorAll("select");
        newLevels.push({ column: selects[0].value, ascending: selects[1].value === "Ascending" });
    }
    sortLevels = newLevels;
    renderTable();
    document.getElementById("sortDialog").close();
});

document.getElementById("addSortLevel").addEventListener("click", () => {
    const sortRows = document.getElementById("sortRows");
    sortRows.appendChild(makeSortRow({ column: TABLE_COLUMNS[0].key, ascending: true }));
});

document.getElementById("loginButton").addEventListener("click", async () => {
    const email = document.getElementById("loginEmail").value;
    const password = document.getElementById("loginPassword").value;
    const { error } = await db.auth.signInWithPassword({ email: email, password: password });
    if (error) { alert("Login failed: " + error.message); return; }
    document.getElementById("loginDialog").close();
    loadFromDatabase();
});

document.getElementById("copyForExcel").addEventListener("click", async () => {
    console.log("copy clicked");
    const sessionID = Number(document.getElementById("gridViewSession").value);
    const exportPrograms = programs.filter(p => p.session_id === sessionID);
    exportPrograms.sort((a, b) =>
        programParameterLookup(a).portfolios.name.localeCompare(programParameterLookup(b).portfolios.name)
        || DAYS.indexOf(a.day) - DAYS.indexOf(b.day)
        || a.start - b.start
    );
    const lines = exportPrograms.map(p => [p.day, programParameterLookup(p).name, toTime(p.start), toTime(p.end), (p.end - p.start) / 60,
    rooms.find(room => room.id === p.room_id).name, p.shift_code,
    sessions.find(session => session.id === p.session_id).name].join("\t"));
    await navigator.clipboard.writeText(lines.join("\n"));
    alert("Copied " + lines.length + " rows.");
});

document.getElementById("loginOpenButton").addEventListener("click", () => {
    document.getElementById("loginDialog").showModal();
});

document.getElementById("staffSave").addEventListener("click", async () => {
    const newStaffMember = {
        first_name: valueOrNull("staffFirstName"),
        last_name: valueOrNull("staffLastName"),
        employee_number: valueOrNull("staffEmployeeNumber"),
        email_work: valueOrNull("staffEmailWork"),
        email_personal: valueOrNull("staffEmailPersonal"),
        phone: valueOrNull("staffPhone"),
        active: document.getElementById("staffActive").checked
    };

    if (!newStaffMember.first_name || !newStaffMember.last_name) {
        alert("First and last name are required.");
        return;
    }

    const { error: errorSave } = editingStaffId
        ? await db.from("dim_staff").update(newStaffMember).eq("id", editingStaffId)
        : await db.from("dim_staff").insert(newStaffMember);
    if (errorSave) {
        alert("Could not save staff: " + errorSave.message);
        return;
    }

    document.getElementById("staffDialog").close();
    loadStaff();
});

document.getElementById("addStaffButton").addEventListener("click", () => openStaffDialog());

document.getElementById("staffCancel").addEventListener("click", () => {
    document.getElementById("staffDialog").close();
});

document.getElementById("shiftPatternSave").addEventListener("click", async () => {
    const saveStatus = document.getElementById("shiftPatternSaveStatus");
    saveStatus.textContent = "Saving changes…";
    const patternType = document.getElementById("shiftPatternType").value;
    const sessionValue = document.getElementById("shiftPatternSession").value;
    const portfolioValue = document.getElementById("shiftPatternPortfolio").value;

    const shiftPatternValues = {
        pattern_type: patternType,
        shift_code: valueOrNull("shiftPatternCode"),
        description: valueOrNull("shiftPatternDescription"),
        session_id: sessionValue === "" ? null : Number(sessionValue),
        portfolio_id: portfolioValue === "" ? null : Number(portfolioValue),
        start_date: valueOrNull("shiftPatternStartDate"),
        end_date: valueOrNull("shiftPatternEndDate")
    };

    if (patternType === "fixed") {
        shiftPatternValues.days = [...document.querySelectorAll("#shiftPatternDays input:checked")].map(checkbox => checkbox.value);
        shiftPatternValues.start_time = valueOrNull("shiftPatternStartTime");
        shiftPatternValues.end_time = valueOrNull("shiftPatternEndTime");
    }

    if (!shiftPatternValues.shift_code) {
        alert("Shift code is required.");
        saveStatus.textContent = "";
        return;
    }
    if (!shiftPatternValues.session_id && (!shiftPatternValues.start_date || !shiftPatternValues.end_date)) {
        alert("Pick a session, or enter both dates.");
        saveStatus.textContent = "";
        return;
    }
    if (patternType === "fixed" && (shiftPatternValues.days.length === 0 || !shiftPatternValues.start_time || !shiftPatternValues.end_time)) {
        alert("A fixed pattern needs at least one day and both times.");
        saveStatus.textContent = "";
        return;
    }

    const { data: savedShiftPattern, error: errorSave } = editingShiftPatternId
        ? await db.from("dim_shift_patterns").update(shiftPatternValues).eq("id", editingShiftPatternId).select().single()
        : await db.from("dim_shift_patterns").insert(shiftPatternValues).select().single();
    if (errorSave) {
        alert("Could not save shift pattern: " + errorSave.message);
        saveStatus.textContent = "";
        return;
    }

    if (pendingContainerProgramIds.length > 0) {
        const { error: errorLink } = await db
            .from("programs")
            .update({ shift_pattern_id: savedShiftPattern.id })
            .in("id", pendingContainerProgramIds);
        if (errorLink) {
            alert("Pattern saved, but linking the blocks failed: " + errorLink.message);
            saveStatus.textContent = "";
            return;
        }

        for (const p of programs) {
            if (pendingContainerProgramIds.includes(p.id)) p.shift_pattern_id = savedShiftPattern.id;
        }
        pendingContainerProgramIds = [];
        selectedProgramIds.clear();
        renderGrid();
    }

    if (patternType === "container") {
        await db.rpc("recalculate_container_pattern", { target_pattern_id: savedShiftPattern.id });
    }

    loadShiftPatterns();

    editingShiftPatternId = savedShiftPattern.id;
    document.querySelector("#shiftPatternDialog h3").textContent = "Edit shift pattern";
    document.getElementById("shiftPatternPositionsSection").hidden = false;
    loadPatternPositions(savedShiftPattern.id);
    saveStatus.textContent = "Saved.";
});

document.getElementById("addPositionButton").addEventListener("click", () => {
    addPatternPosition({ job_code_id: jobCodes[0]?.id });
});

document.getElementById("refreshPrograms").addEventListener("click", reloadPrograms);
document.getElementById("programsTab").addEventListener("click", () => showTab("programs"));
document.getElementById("staffingTab").addEventListener("click", () => showTab("staffing"));
document.getElementById("gridViewButton").addEventListener("click", () => showProgramView("grid"));
document.getElementById("tableViewButton").addEventListener("click", () => showProgramView("table"));
document.getElementById("staffTab").addEventListener("click", () => showStaffingView("staff"));
document.getElementById("patternsTab").addEventListener("click", () => showStaffingView("patterns"));
document.getElementById("assignmentsTab").addEventListener("click", () => showStaffingView("assignments"));

document.getElementById("addShiftPatternButton").addEventListener("click", () => openShiftPatternDialog());
document.getElementById("shiftPatternCancel").addEventListener("click", () => document.getElementById("shiftPatternDialog").close());
document.getElementById("shiftPatternType").addEventListener("change", showShiftPatternTypeFields);
document.getElementById("patternsSession").addEventListener("change", renderShiftPatterns);

document.getElementById("shiftPatternClose").addEventListener("click", () => { document.getElementById("shiftPatternDialog").close(); });

showTab("programs");

fillDropDown("addDay", DAYS);


renderGrid();
loadFromDatabase();