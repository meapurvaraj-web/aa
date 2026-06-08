const API_STATE = "/api/state";
const PIN_KEY = "labor-attendance-pin";

const state = { labors: [], attendance: {}, selectedDate: todayKey() };
let savingTimer;

const laborForm = document.querySelector("#laborForm");
const attendanceDate = document.querySelector("#attendanceDate");
const rowsEl = document.querySelector("#attendanceRows");
const emptyState = document.querySelector("#emptyState");
const searchInput = document.querySelector("#searchInput");
const registerSubtext = document.querySelector("#registerSubtext");
const rowTemplate = document.querySelector("#rowTemplate");
const sampleBtn = document.querySelector("#sampleBtn");
const clearDayBtn = document.querySelector("#clearDayBtn");
const exportCsvBtn = document.querySelector("#exportCsvBtn");
const backupBtn = document.querySelector("#backupBtn");
const restoreInput = document.querySelector("#restoreInput");
const printBtn = document.querySelector("#printBtn");

attendanceDate.value = state.selectedDate;

laborForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(laborForm);
  const name = String(formData.get("laborName") || "").trim();
  const role = String(formData.get("laborRole") || "").trim();
  const wage = Number(formData.get("laborWage") || 0);

  if (!name) return;

  state.labors.push({
    id: crypto.randomUUID(),
    name,
    role,
    wage: Number.isFinite(wage) ? wage : 0
  });

  laborForm.reset();
  saveAndRender();
});

attendanceDate.addEventListener("change", () => {
  state.selectedDate = attendanceDate.value || todayKey();
  saveAndRender();
});

searchInput.addEventListener("input", render);

sampleBtn.addEventListener("click", () => {
  if (state.labors.length > 0 && !confirm("This will add sample laborers to your existing list.")) return;

  const samples = [
    ["Ramesh Kumar", "Mason", 900],
    ["Sanjay Yadav", "Helper", 650],
    ["Iqbal Khan", "Painter", 800],
    ["Mohan Singh", "Electrician", 1000]
  ];

  samples.forEach(([name, role, wage]) => {
    state.labors.push({ id: crypto.randomUUID(), name, role, wage });
  });
  saveAndRender();
});

clearDayBtn.addEventListener("click", () => {
  const date = currentDate();
  if (!state.attendance[date]) return;
  if (!confirm(`Clear all attendance entries for ${formatDate(date)}?`)) return;
  delete state.attendance[date];
  saveAndRender();
});

exportCsvBtn.addEventListener("click", () => {
  const date = currentDate();
  const csv = toCsv(getVisibleLabors().map((labor) => rowDataFor(labor, date)));
  downloadBlob(csv, `attendance-${date}.csv`, "text/csv");
});

backupBtn.addEventListener("click", () => {
  downloadBlob(JSON.stringify(state, null, 2), "labor-attendance-backup.json", "application/json");
});

restoreInput.addEventListener("change", async () => {
  const [file] = restoreInput.files;
  if (!file) return;

  try {
    const imported = JSON.parse(await file.text());
    if (!Array.isArray(imported.labors) || typeof imported.attendance !== "object") {
      throw new Error("Invalid backup file");
    }
    state.labors = imported.labors;
    state.attendance = imported.attendance || {};
    state.selectedDate = imported.selectedDate || todayKey();
    attendanceDate.value = state.selectedDate;
    saveAndRender();
  } catch (error) {
    alert("Could not import this backup file.");
  } finally {
    restoreInput.value = "";
  }
});

printBtn.addEventListener("click", () => window.print());

async function init() {
  try {
    const remoteState = await requestState();
    Object.assign(state, normalizeState(remoteState));
    attendanceDate.value = state.selectedDate || todayKey();
  } catch (error) {
    alert("Could not load online attendance data. Please check the server or PIN.");
  }
  render();
}

function render() {
  const date = currentDate();
  const visibleLabors = getVisibleLabors();
  rowsEl.innerHTML = "";

  visibleLabors.forEach((labor) => {
    const entry = getEntry(labor.id, date);
    const row = rowTemplate.content.firstElementChild.cloneNode(true);

    row.dataset.id = labor.id;
    row.className = `status-${entry.status}`;
    row.querySelector(".row-name").textContent = labor.name;
    row.querySelector(".row-role").textContent = [labor.role, labor.wage ? money(labor.wage) : ""].filter(Boolean).join(" / ");
    row.querySelector(".status-select").value = entry.status;
    row.querySelector(".time-in").value = entry.timeIn;
    row.querySelector(".time-out").value = entry.timeOut;
    row.querySelector(".overtime").value = entry.overtime || "";
    row.querySelector(".notes").value = entry.notes;
    row.querySelector(".pay-cell").textContent = money(calculatePay(labor, entry));

    row.querySelector(".status-select").addEventListener("change", (event) => updateEntry(labor.id, { status: event.target.value }));
    row.querySelector(".time-in").addEventListener("change", (event) => updateEntry(labor.id, { timeIn: event.target.value }));
    row.querySelector(".time-out").addEventListener("change", (event) => updateEntry(labor.id, { timeOut: event.target.value }));
    row.querySelector(".overtime").addEventListener("input", (event) => updateEntry(labor.id, { overtime: event.target.value }));
    row.querySelector(".notes").addEventListener("input", (event) => updateEntry(labor.id, { notes: event.target.value }));
    row.querySelector(".remove-btn").addEventListener("click", () => removeLabor(labor.id));

    rowsEl.appendChild(row);
  });

  updateSummary();
  emptyState.hidden = state.labors.length > 0;
  registerSubtext.textContent = state.labors.length
    ? `${visibleLabors.length} of ${state.labors.length} laborers shown for ${formatDate(date)}`
    : "No laborers added yet.";
}

function updateEntry(laborId, changes) {
  const date = currentDate();
  state.attendance[date] = state.attendance[date] || {};
  state.attendance[date][laborId] = { ...defaultEntry(), ...state.attendance[date][laborId], ...changes };
  saveAndRender(true);
}

function removeLabor(laborId) {
  const labor = state.labors.find((item) => item.id === laborId);
  if (!labor || !confirm(`Remove ${labor.name} from the labor list?`)) return;

  state.labors = state.labors.filter((item) => item.id !== laborId);
  Object.values(state.attendance).forEach((day) => delete day[laborId]);
  saveAndRender();
}

function updateSummary() {
  const date = currentDate();
  const counts = { present: 0, absent: 0, half: 0, leave: 0 };
  let total = 0;

  state.labors.forEach((labor) => {
    const entry = getEntry(labor.id, date);
    counts[entry.status] += 1;
    total += calculatePay(labor, entry);
  });

  document.querySelector("#presentCount").textContent = counts.present;
  document.querySelector("#absentCount").textContent = counts.absent;
  document.querySelector("#halfCount").textContent = counts.half;
  document.querySelector("#wageTotal").textContent = money(total);
}

function getVisibleLabors() {
  const query = searchInput.value.trim().toLowerCase();
  if (!query) return state.labors;
  return state.labors.filter((labor) => `${labor.name} ${labor.role}`.toLowerCase().includes(query));
}

function rowDataFor(labor, date) {
  const entry = getEntry(labor.id, date);
  return {
    Date: date,
    Name: labor.name,
    Role: labor.role,
    Status: entry.status,
    "In Time": entry.timeIn,
    "Out Time": entry.timeOut,
    "OT Hours": entry.overtime || 0,
    "Daily Wage": labor.wage || 0,
    Pay: calculatePay(labor, entry),
    Notes: entry.notes
  };
}

function getEntry(laborId, date) {
  return { ...defaultEntry(), ...(state.attendance[date] || {})[laborId] };
}

function defaultEntry() {
  return {
    status: "present",
    timeIn: "",
    timeOut: "",
    overtime: "",
    notes: ""
  };
}

function calculatePay(labor, entry) {
  const wage = Number(labor.wage || 0);
  const overtime = Number(entry.overtime || 0);
  const hourlyRate = wage / 8;

  if (entry.status === "absent" || entry.status === "leave") return 0;
  if (entry.status === "half") return Math.round(wage / 2 + overtime * hourlyRate);
  return Math.round(wage + overtime * hourlyRate);
}

function currentDate() {
  return attendanceDate.value || todayKey();
}

function saveAndRender(debounce = false) {
  state.selectedDate = currentDate();
  render();
  clearTimeout(savingTimer);
  savingTimer = setTimeout(() => saveState(), debounce ? 350 : 0);
}

async function requestState() {
  const response = await fetch(API_STATE, { headers: authHeaders() });
  if (response.status === 401) {
    askForPin();
    return requestState();
  }
  if (!response.ok) throw new Error("Could not load attendance");
  return response.json();
}

async function saveState() {
  const response = await fetch(API_STATE, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(normalizeState(state))
  });

  if (response.status === 401) {
    askForPin();
    return saveState();
  }
  if (!response.ok) alert("Attendance could not be saved online.");
}

function authHeaders() {
  const pin = localStorage.getItem(PIN_KEY);
  return pin ? { "x-app-pin": pin } : {};
}

function askForPin() {
  const pin = prompt("Enter attendance app PIN");
  if (pin === null) throw new Error("PIN required");
  localStorage.setItem(PIN_KEY, pin.trim());
}

function normalizeState(input) {
  return {
    labors: Array.isArray(input.labors) ? input.labors : [],
    attendance: input.attendance && typeof input.attendance === "object" ? input.attendance : {},
    selectedDate: input.selectedDate || todayKey()
  };
}

function toCsv(rows) {
  const headers = ["Date", "Name", "Role", "Status", "In Time", "Out Time", "OT Hours", "Daily Wage", "Pay", "Notes"];
  const lines = [headers.join(",")];
  rows.forEach((row) => {
    lines.push(headers.map((header) => csvCell(row[header])).join(","));
  });
  return lines.join("\n");
}

function csvCell(value) {
  const text = String(value ?? "");
  if (!/[",\n]/.test(text)) return text;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function money(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(value || 0);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(`${value}T00:00:00`));
}

function todayKey() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

init();
