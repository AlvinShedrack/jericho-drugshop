const STORE = {
  users: "users",
  suppliers: "suppliers",
  medicines: "medicines",
  batches: "batches",
  sales: "sales",
  purchases: "purchases",
  expenses: "expenses",
  auditLogs: "auditLogs"
};

const SESSION_KEY = "my_rx_session_user";
let currentUser = null;
let cart = [];
let purchaseLines = [];
let currentReceiptSale = null;
let editingSaleId = null;
let editingPurchaseId = null;
let deferredInstallPrompt = null;

const BRAND = {
  name: "Jericho First Aid Drug Shop",
  tagline: "caring passionately for your health and drug needs",
  receiptTagline: "Thank you for choosing Jericho First Aid Drug Shop.",
  logo: "./assets/budadiri-logo.png",
  address: "Located at UTC, Namagumba Budadiri highway",
  phone: "0774 658 920 / 0753 635 469 / 0756 303 274",
  email: "annapatiencenuduwa@gmail.com"
};

const pageMeta = {
  dashboard: ["Dashboard", "Business overview and alerts"],
  inventory: ["Inventory", "Medicine stock, batches, prices, and expiry"],
  sales: ["Sales POS", "Sell medicine and print receipts"],
  purchases: ["Purchases", "Record stock-in and supplier purchases"],
  suppliers: ["Suppliers", "Supplier contacts and purchase source records"],
  reports: ["Reports", "Sales, profit, low stock, expiry, and stock value"],
  users: ["Users", "Manage local app users and roles"],
  backup: ["Backup", "Export and import offline data"]
};

function $(id) {
  return document.getElementById(id);
}

function formatMoney(amount) {
  return "USh " + Number(amount || 0).toLocaleString("en-UG", {
    maximumFractionDigits: 0
  });
}

function formatDateDisplay(dateString) {
  if (!dateString) return "";
  const raw = String(dateString).trim();

  if (/^\d{2}-\d{2}-\d{4}$/.test(raw)) return raw;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [yyyy, mm, dd] = raw.split("-");
    return `${dd}-${mm}-${yyyy}`;
  }

  const date = new Date(raw);
  if (!Number.isNaN(date.getTime())) {
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const yyyy = date.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }

  return raw;
}

function normalizeDateInput(value) {
  if (!value) return "";

  let input = String(value).trim().replaceAll("/", "-");

  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [yyyy, mm, dd] = input.split("-");
    return `${dd}-${mm}-${yyyy}`;
  }

  if (/^\d{2}-\d{2}-\d{4}$/.test(input)) {
    return input;
  }

  const digits = input.replace(/\D/g, "");
  if (digits.length === 8) {
    const dd = digits.slice(0, 2);
    const mm = digits.slice(2, 4);
    const yyyy = digits.slice(4, 8);
    return `${dd}-${mm}-${yyyy}`;
  }

  return input;
}

function toIsoDate(dateString) {
  if (!dateString) return "";

  const value = String(dateString).trim().replaceAll("/", "-");

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  if (/^\d{2}-\d{2}-\d{4}$/.test(value)) {
    const [dd, mm, yyyy] = value.split("-");
    return `${yyyy}-${mm}-${dd}`;
  }

  return "";
}

function attachDateMask(id) {
  const input = $(id);
  if (!input) return;

  input.addEventListener("input", event => {
    let value = event.target.value.replace(/\D/g, "").slice(0, 8);

    if (value.length > 4) {
      value = `${value.slice(0, 2)}-${value.slice(2, 4)}-${value.slice(4)}`;
    } else if (value.length > 2) {
      value = `${value.slice(0, 2)}-${value.slice(2)}`;
    }

    event.target.value = value;
  });
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function isSameDay(isoDate, dateString) {
  const left = String(isoDate || "").slice(0, 10);
  const right = toIsoDate(dateString) || String(dateString || "").slice(0, 10);

  return left === right;
}

function daysUntil(dateString) {
  if (!dateString) return 999999;

  const isoDate = toIsoDate(dateString);
  if (!isoDate) return 999999;

  const today = new Date(`${todayISO()}T00:00:00`);
  const target = new Date(`${isoDate}T00:00:00`);

  if (Number.isNaN(target.getTime())) return 999999;

  return Math.ceil((target - today) / (1000 * 60 * 60 * 24));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function simpleHash(text) {
  let hash = 0;
  const input = String(text || "");
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) - hash) + input.charCodeAt(i);
    hash |= 0;
  }
  return `h_${Math.abs(hash)}`;
}

function showToast(message) {
  const toast = document.getElementById("toast");

  if (!toast) {
    console.log("Toast:", message);
    return;
  }

  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

function requireRole(roles) {
  return currentUser && roles.includes(currentUser.role);
}

function isDispenser() {
  return currentUser?.role === "Dispenser";
}
function getReceiptCashierName(user) {
  if (!user) return "System User";
  return user.name || user.role || "System User";
}
function isAdministrator() {
  return currentUser?.role === "Administrator";
}

function isDirector() {
  return currentUser?.role === "Director";
}

function supplierName(suppliers, id) {
  const supplier = suppliers.find(item => Number(item.id) === Number(id));
  return supplier ? supplier.name : "Not set";
}

function normalizeRecordId(id) {
  const value = String(id ?? "").trim();

  if (value !== "" && /^-?\d+$/.test(value)) {
    return Number(value);
  }

  return value;
}

async function findLocalRecordById(storeName, id) {
  if (id === undefined || id === null || id === "") return null;
  const normalizedId = normalizeRecordId(id);

  let record = await getById(storeName, normalizedId);
  if (record) return record;

  const records = await getAll(storeName);
  return records.find(item => String(item.id) === String(id)) || null;
}

async function recalculateMedicineFromBatches(medicineId) {
  const med = await findLocalRecordById(STORE.medicines, medicineId);
  if (!med) return null;

  const allBatches = (await getAll(STORE.batches)).filter(b =>
    b &&
    !b._deleted &&
    String(b.medicineId) === String(med.id)
  );

  const totalQty = allBatches.reduce((sum, b) => sum + Math.max(0, Number(b.quantity || 0)), 0);

  const activeBatches = allBatches
    .filter(b => Number(b.quantity || 0) > 0)
    .sort((a, b) => {
      const isoA = toIsoDate(a.expiryDate) || "9999-12-31";
      const isoB = toIsoDate(b.expiryDate) || "9999-12-31";
      return isoA.localeCompare(isoB);
    });

  const primaryBatch = activeBatches[0] || allBatches[allBatches.length - 1] || null;

  med.quantity = totalQty;
  if (primaryBatch) {
    med.batchNo = primaryBatch.batchNo || med.batchNo || "";
    med.expiryDate = primaryBatch.expiryDate || med.expiryDate || "";
    if (primaryBatch.buyingPrice !== undefined) med.buyingPrice = Number(primaryBatch.buyingPrice || 0);
    if (primaryBatch.retailPrice !== undefined && Number(primaryBatch.retailPrice) > 0) {
      med.sellingPrice = Number(primaryBatch.retailPrice);
    }
  }
  med.updatedAt = new Date().toISOString();

  await putRecord(STORE.medicines, med);
  return med;
}

async function adjustBatchStock(batchId, medicineId, batchNo, deltaQty, meta = {}) {
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted);
  let targetBatch = null;

  if (batchId) {
    targetBatch = batches.find(b => String(b.id) === String(batchId)) || null;
  }

  if (!targetBatch && medicineId && batchNo) {
    targetBatch = batches.find(b =>
      String(b.medicineId) === String(medicineId) &&
      String(b.batchNo || "").trim().toLowerCase() === String(batchNo || "").trim().toLowerCase()
    ) || null;
  }

  if (targetBatch) {
    targetBatch.quantity = Math.max(0, Number(targetBatch.quantity || 0) + Number(deltaQty || 0));
    if (meta.unitCost !== undefined && Number(deltaQty) > 0) {
      targetBatch.buyingPrice = Number(meta.unitCost || 0);
    }
    if (meta.retailPrice !== undefined && Number(meta.retailPrice) > 0) {
      targetBatch.retailPrice = Number(meta.retailPrice);
    }
    if (meta.expiryDate) {
      targetBatch.expiryDate = meta.expiryDate;
    }
    if (meta.supplierId) {
      targetBatch.supplierId = meta.supplierId;
    }
    if (meta.invoiceNo) {
      targetBatch.invoiceNo = meta.invoiceNo;
    }
    targetBatch.updatedAt = new Date().toISOString();
    await putRecord(STORE.batches, targetBatch);
    if (medicineId) {
      await recalculateMedicineFromBatches(medicineId);
    }
    return targetBatch;
  }

  if (Number(deltaQty) > 0 && medicineId) {
    const med = await findLocalRecordById(STORE.medicines, medicineId);
    const newBatch = {
      medicineId: med ? med.id : medicineId,
      medicineName: med ? med.name : (meta.medicineName || ""),
      batchNo: batchNo || "BATCH-1",
      expiryDate: meta.expiryDate || "",
      quantity: Number(deltaQty || 0),
      buyingPrice: Number(meta.unitCost ?? med?.buyingPrice ?? 0),
      retailPrice: Number(meta.retailPrice ?? med?.sellingPrice ?? 0),
      supplierId: meta.supplierId || "",
      invoiceNo: meta.invoiceNo || "",
      purchaseDate: meta.purchaseDate || formatDateDisplay(new Date().toISOString()),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const newId = await addRecord(STORE.batches, newBatch);
    await recalculateMedicineFromBatches(medicineId);
    return { ...newBatch, id: newId };
  }

  if (medicineId) {
    const med = await findLocalRecordById(STORE.medicines, medicineId);
    if (med) {
      med.quantity = Math.max(0, Number(med.quantity || 0) + Number(deltaQty || 0));
      med.updatedAt = new Date().toISOString();
      await putRecord(STORE.medicines, med);
    }
  }

  return null;
}

async function seedInitialData() {
  const users = await getAll(STORE.users);
  const existingEmails = new Set(users.map(user => String(user.email || "").toLowerCase()));
  const defaultUsers = [
    {
      id: 1,
      name: "System Administrator",
      email: "admin@jericho.com",
      passwordHash: simpleHash("admin@2026"),
      role: "Administrator",
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 2,
      name: "PATIENCE ANNA MUDUWA",
      email: "patienceannamuduwa@gmail.com",
      passwordHash: simpleHash("Budadiri"),
      role: "Director",
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 4,
      name: "Main Dispenser",
      email: "dispenser@jericho.com",
      passwordHash: simpleHash("disp2@2026"),
      role: "Dispenser",
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 5,
      name: "EDRINE CHRIS",
      email: "edrine@gmail.com",
      passwordHash: simpleHash("Edrine"),
      role: "Dispenser",
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 6,
      name: "DR. MIKE",
      email: "mike@gmail.com",
      passwordHash: simpleHash("Mike"),
      role: "Dispenser",
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 7,
      name: "Director",
      email: "director@jericho.com",
      passwordHash: simpleHash("dir@2026"),
      role: "Director",
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ];

  for (const user of defaultUsers) {
    const emailKey = String(user.email || "").toLowerCase();
    if (existingEmails.has(emailKey)) continue;
    await addRecord(STORE.users, user);
    existingEmails.add(emailKey);
  }

  const suppliers = await getAll(STORE.suppliers);
  if (!suppliers.length) {
    await addRecord(STORE.suppliers, {
      id: 1,
      name: "Default Supplier",
      phone: "",
      email: "",
      address: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  }
}

async function writeAudit(action, details = {}) {
  if (!currentUser) return;
  await addRecord(STORE.auditLogs, {
    action,
    details,
    userId: currentUser.id,
    userName: currentUser.name,
    createdAt: new Date().toISOString()
  });
}

async function login(email, password) {
  const users = await getAll(STORE.users);
  const user = users.find(item => item.email.toLowerCase() === email.toLowerCase());

  if (!user || !user.isActive || user.passwordHash !== simpleHash(password)) {
    throw new Error("Invalid email or password.");
  }

  currentUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };

  localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
  await writeAudit("login", { email: user.email });
  showApp();
}

function logout() {
  currentUser = null;
  localStorage.removeItem(SESSION_KEY);

  document.body.classList.remove("is-authenticated");

  $("appShell").classList.add("hidden");
  $("loginScreen").classList.remove("hidden");
}

function showApp() {
  document.body.classList.add("is-authenticated");

  $("loginScreen").classList.add("hidden");
  $("appShell").classList.remove("hidden");
  $("currentUserText").innerHTML = `<strong>${escapeHtml(currentUser.name)}</strong><br>${escapeHtml(currentUser.role)}`;
  applyRoleAccess();
  showPage("dashboard");
  refreshAll();

  if (typeof startAutoSync === "function") {
    startAutoSync();
  }
}

function applyRoleAccess() {
  const manager = ["Administrator", "Director"].includes(currentUser?.role);
  const directorOnly = currentUser?.role === "Director";

  document.querySelectorAll(".admin-only").forEach(el => {
    el.classList.toggle("hidden", !manager);
  });

  document.querySelectorAll(".director-only").forEach(el => {
    el.classList.toggle("hidden", !directorOnly);
  });

  document.querySelectorAll(".pharmacist-admin-only").forEach(el => {
    el.classList.toggle("hidden", !manager);
  });

  const saleType = $("saleType");
  if (saleType) {
    if (isDispenser()) {
      saleType.value = "retail";
      saleType.disabled = true;

      Array.from(saleType.options).forEach(option => {
        option.hidden = option.value !== "retail";
      });
    } else {
      saleType.disabled = false;

      Array.from(saleType.options).forEach(option => {
        option.hidden = false;
      });
    }
  }

  const usersNav = document.querySelector('.nav-link[data-page="users"]');
  if (usersNav) {
    usersNav.classList.toggle("hidden", !manager);
  }
}

function showPage(pageId) {
  if (pageId === "users" && !requireRole(["Administrator", "Director"])) {
    showToast("Only Administrator or Director can open Users.");
    return;
  }

  document.querySelectorAll(".page").forEach(page => page.classList.remove("active"));
  document.querySelectorAll(".nav-link").forEach(link => link.classList.remove("active"));

  $(pageId).classList.add("active");
  const activeNavLink = document.querySelector(`.nav-link[data-page="${pageId}"]`);
  activeNavLink?.classList.add("active");

  if (window.innerWidth <= 768 && activeNavLink) {
    activeNavLink.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest"
    });
  }

  const [title, subtitle] = pageMeta[pageId] || ["My Rx", ""];
  $("pageTitle").textContent = title;
  $("pageSubtitle").textContent = subtitle;

  if (pageId === "reports" || pageId === "sales") {
    renderMonthlySales();
  }
  if (pageId === "reports") {
    renderReports();
  }
}

function openModal(id) {
  $(id).classList.remove("hidden");
}

function closeModal(id) {
  $(id).classList.add("hidden");
}

async function getDashboardStats() {
  const medicines = await getAll(STORE.medicines);
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted);
  const sales = (await getAll(STORE.sales)).filter(s => s && !s._deleted);
  const today = todayISO();

  const todaySalesList = sales.filter(sale => isSameDay(sale.createdAt, today));

  const lowStock = medicines.filter(med => (Number(med.quantity) || 0) <= (Number(med.reorderLevel) || 5));

  const alertSources = batches.length ? batches : medicines;
  const expiring = alertSources.filter(item => item.expiryDate && daysUntil(item.expiryDate) >= 0 && daysUntil(item.expiryDate) <= 90);
  const expired = alertSources.filter(item => item.expiryDate && daysUntil(item.expiryDate) < 0);

  const todaySalesTotal = todaySalesList.reduce((sum, sale) => sum + (Number(sale.total) || 0), 0);
  const todayProfitTotal = todaySalesList.reduce((sum, sale) => sum + (Number(sale.profit) || 0), 0);
  const stockValue = batches.length
    ? batches.reduce((sum, b) => sum + ((Number(b.quantity) || 0) * (Number(b.buyingPrice) || 0)), 0)
    : medicines.reduce((sum, med) => sum + ((Number(med.quantity) || 0) * (Number(med.buyingPrice) || 0)), 0);

  const recentSales = [...sales]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 15);

  return {
    medicinesCount: medicines.length,
    today,
    todaySalesTotal,
    todayProfitTotal,
    stockValue,
    lowStock,
    expiring,
    expired,
    recentSales
  };
}

async function renderDashboard() {
  try {
    const stats = await getDashboardStats();

    $("dashTotalMedicines").textContent = stats.medicinesCount;
    $("dashLowStock").textContent = stats.lowStock.length;
    $("dashExpiring").textContent = stats.expiring.length;
    $("dashTodaySales").textContent = formatMoney(stats.todaySalesTotal);
    $("dashTodayProfit").textContent = formatMoney(stats.todayProfitTotal);
    $("dashStockValue").textContent = formatMoney(stats.stockValue);

    const topRecent = stats.recentSales.slice(0, 8);
    $("recentSalesTable").innerHTML = topRecent.length ? topRecent.map(sale => `
      <tr>
        <td>${escapeHtml(sale.receiptNo)}</td>
        <td>${escapeHtml(sale.customerName || "Walk-in")}</td>
        <td>${formatMoney(sale.total)}</td>
        <td>${new Date(sale.createdAt).toLocaleString()}</td>
      </tr>
    `).join("") : `<tr><td colspan="4">No sales yet.</td></tr>`;

    const alerts = [
      ...stats.expired
        .filter(item => item.expiryDate)
        .slice(0, 5)
        .map(item => {
          const label = item.medicineName || item.name || "Medicine";
          const batchStr = item.batchNo ? `Batch ${item.batchNo} ` : "";
          return {
            type: "danger",
            title: `${label} expired`,
            detail: `${batchStr}expired on ${formatDateDisplay(item.expiryDate)}`.trim()
          };
        }),
      ...stats.expiring
        .filter(item => item.expiryDate)
        .slice(0, 5)
        .map(item => {
          const label = item.medicineName || item.name || "Medicine";
          const batchStr = item.batchNo ? `Batch ${item.batchNo} ` : "";
          return {
            type: "warning",
            title: `${label} expiring soon`,
            detail: `${batchStr}expires on ${formatDateDisplay(item.expiryDate)}`.trim()
          };
        }),
      ...stats.lowStock.slice(0, 5).map(med => ({
        type: "info",
        title: `${med.name} low stock`,
        detail: `${med.quantity} left. Reorder level is ${med.reorderLevel || 5}.`
      }))
    ];

    $("alertsList").innerHTML = alerts.length ? alerts.slice(0, 8).map(alert => `
      <div class="alert-item">
        <div><strong>${escapeHtml(alert.title)}</strong><br><span class="muted">${escapeHtml(alert.detail)}</span></div>
        <span class="badge ${alert.type}">${alert.type}</span>
      </div>
    `).join("") : `<div class="warning-box">No priority alerts.</div>`;
  } catch (error) {
    console.error("Error rendering dashboard:", error);
    $("alertsList").innerHTML = `<div class="warning-box" style="color: red;">Failed to load dashboard data. Please refresh the page.</div>`;
  }
}

async function renderInventory() {
  const medicines = await getAll(STORE.medicines);
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted);
  const suppliers = await getAll(STORE.suppliers);
  const medicineSearch = $("medicineSearch");
  const medicineStatusFilter = $("medicineStatusFilter");
  const canManagePricing = requireRole(["Administrator", "Director"]);
  const search = (medicineSearch?.value || "").toLowerCase().trim();
  const filter = medicineStatusFilter?.value || "all";

  let filtered = medicines.filter(med => {
    const medBatches = batches.filter(b => String(b.medicineId) === String(med.id));
    const batchText = medBatches.map(b => `${b.batchNo || ""} ${b.expiryDate || ""}`).join(" ");
    const supplier = supplierName(suppliers, med.supplierId).toLowerCase();
    const haystack = `${med.name} ${med.genericName} ${med.batchNo} ${batchText} ${med.category} ${supplier}`.toLowerCase();
    return haystack.includes(search);
  });

  filtered = filtered.filter(med => {
    const medBatches = batches.filter(b => String(b.medicineId) === String(med.id));
    const dates = medBatches.length ? medBatches.map(b => daysUntil(b.expiryDate)) : [daysUntil(med.expiryDate)];
    const minDays = Math.min(...dates);
    const isLow = Number(med.quantity) <= Number(med.reorderLevel || 5);
    if (filter === "low") return isLow;
    if (filter === "expiring") return minDays >= 0 && minDays <= 90;
    if (filter === "expired") return minDays < 0;
    return true;
  });

  filtered.sort((a, b) => a.name.localeCompare(b.name));

  $("medicineTable").innerHTML = filtered.length ? filtered.map(med => {
    const medBatches = batches.filter(b => String(b.medicineId) === String(med.id) && Number(b.quantity || 0) > 0);
    const batchSummary = medBatches.length
      ? medBatches.map(b => `Batch ${escapeHtml(b.batchNo)}: ${Number(b.quantity)} @ ${formatMoney(b.retailPrice || med.sellingPrice)} (Exp ${escapeHtml(formatDateDisplay(b.expiryDate) || "N/A")})`).join("<br>")
      : `Total Qty: ${Number(med.quantity || 0)}`;
    const canEdit = requireRole(["Administrator", "Director"]);
    return `
      <tr>
        <td><strong>${escapeHtml(med.name)}</strong><br><span class="muted">${escapeHtml(med.genericName || "")}</span></td>
        <td>${escapeHtml(med.category || "")}</td>
        <td>${formatMoney(med.sellingPrice)}</td>
        ${canManagePricing ? `<td>${formatMoney(med.wholesalePrice)}</td>` : ""}
        <td>${Number(med.reorderLevel || 5)}</td>
        <td>${batchSummary}${med.notes ? `<br><span class="muted">${escapeHtml(med.notes)}</span>` : ""}</td>
        <td>
          ${canEdit ? `<button class="table-btn" data-action="edit-medicine" data-id="${med.id}">Edit</button>` : ""}
          ${canEdit ? `<button class="table-btn danger" data-action="delete-medicine" data-id="${med.id}">Delete</button>` : ""}
        </td>
      </tr>
    `;
  }).join("") : `<tr><td colspan="7">No medicines found.</td></tr>`;
}

async function populateSupplierOptions() {
  const suppliers = await getAll(STORE.suppliers);
  const options = suppliers.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  if ($("medicineSupplier")) $("medicineSupplier").innerHTML = `<option value="">Not set</option>${options}`;
  if ($("purchaseSupplierSelect")) $("purchaseSupplierSelect").innerHTML = suppliers.length ? options : `<option value="">Add supplier first</option>`;
}

async function populateMedicineOptions() {
  const medicines = await getAll(STORE.medicines);
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted && Number(b.quantity || 0) > 0);
  const canManagePricing = requireRole(["Administrator", "Director"]);

  const saleOptions = medicines
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(med => {
      const medBatches = batches.filter(b => String(b.medicineId) === String(med.id));
      const batchCountLabel = medBatches.length ? ` | ${medBatches.length} batch(es)` : "";
      const priceLabel = canManagePricing && med.wholesalePrice
        ? ` | Wholesale ${formatMoney(med.wholesalePrice)}`
        : "";

      return `<option value="${escapeHtml(med.name)}">${escapeHtml(med.name)} | Qty ${med.quantity}${batchCountLabel} | ${formatMoney(med.sellingPrice)}${priceLabel}</option>`;
    })
    .join("");

  if ($("saleMedicineList")) {
    $("saleMedicineList").innerHTML = saleOptions;
  }

  if ($("saleMedicineSelect")) {
    $("saleMedicineSelect").placeholder = "Select or type medicine";
  }

  const purchaseOptions = medicines
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(med => `<option value="${escapeHtml(med.name)}"></option>`)
    .join("");

  if ($("purchaseMedicineList")) {
    $("purchaseMedicineList").innerHTML = purchaseOptions;
  }

  if ($("purchaseMedicineSelect")) {
    $("purchaseMedicineSelect").placeholder = "Select or type medicine";
  }

  await populateSaleBatchOptions($("saleMedicineSelect")?.value || "");
}

async function populateSaleBatchOptions(medicineName = "", selectedBatchId = "", selectedBatchNo = "") {
  const select = $("saleBatchSelect");
  if (!select) return;

  const cleanName = String(medicineName || $("saleMedicineSelect")?.value || "").trim().toLowerCase();
  if (!cleanName) {
    select.innerHTML = `<option value="">Select medicine first</option>`;
    return;
  }

  const batches = (await getAll(STORE.batches))
    .filter(b => b && !b._deleted)
    .filter(b => String(b.medicineName || "").trim().toLowerCase() === cleanName)
    .filter(b => Number(b.quantity || 0) > 0 || (selectedBatchId && String(b.id) === String(selectedBatchId)))
    .sort((a, b) => {
      const isoA = toIsoDate(a.expiryDate) || "9999-12-31";
      const isoB = toIsoDate(b.expiryDate) || "9999-12-31";
      return isoA.localeCompare(isoB);
    });

  if (!batches.length) {
    select.innerHTML = `<option value="">Manual / No active batch</option>`;
    return;
  }

  select.innerHTML = batches.map(b => `
    <option value="${escapeHtml(b.id)}">
      Batch ${escapeHtml(b.batchNo)} | Exp: ${escapeHtml(formatDateDisplay(b.expiryDate) || "N/A")} | Qty: ${Number(b.quantity || 0)} | ${formatMoney(b.retailPrice || 0)}
    </option>
  `).join("");

  if (selectedBatchId && batches.some(b => String(b.id) === String(selectedBatchId))) {
    select.value = String(selectedBatchId);
  } else if (selectedBatchNo) {
    const matchByNo = batches.find(b => String(b.batchNo).toLowerCase() === String(selectedBatchNo).toLowerCase());
    if (matchByNo) select.value = String(matchByNo.id);
  }
}

async function openMedicineForm(id = null) {
  await populateSupplierOptions();

  $("medicineForm").reset();
  $("medicineId").value = "";
  $("reorderLevel").value = 5;

  if (id) {
    const med = await findLocalRecordById(STORE.medicines, id);

    if (!med) {
      return showToast("Medicine not found. Refresh and try again.");
    }

    $("medicineModalTitle").textContent = "Edit Medicine";
    $("medicineId").value = med.id;
    $("medicineName").value = med.name || "";
    $("genericName").value = med.genericName || "";
    $("category").value = med.category || "";
    $("sellingPrice").value = med.sellingPrice || 0;
    $("wholesalePrice").value = med.wholesalePrice || 0;
    $("reorderLevel").value = med.reorderLevel || 5;
    $("medicineNotes").value = med.notes || "";
  } else {
    $("medicineModalTitle").textContent = "Add Medicine";
  }

  openModal("medicineModal");

  setTimeout(() => {
    const firstField = $("medicineName");
    if (firstField) firstField.focus();
  }, 100);
}

async function saveMedicine(event) {
  event.preventDefault();

  if (!requireRole(["Administrator", "Director"])) {
    showToast("Only Admin or Director can save medicines.");
    return;
  }

  const id = $("medicineId").value;
  const existing = id ? await findLocalRecordById(STORE.medicines, id) : null;

  const record = {
    ...(existing || {}),
    name: $("medicineName").value.trim(),
    genericName: $("genericName").value.trim(),
    category: $("category").value.trim(),
    quantity: existing ? Number(existing.quantity || 0) : 0,
    sellingPrice: Number($("sellingPrice").value || 0),
    wholesalePrice: Number($("wholesalePrice").value || 0),
    reorderLevel: Number($("reorderLevel").value || 5),
    notes: $("medicineNotes").value.trim(),
    updatedAt: new Date().toISOString()
  };

  if (!record.name) {
    showToast("Medicine name is required.");
    return;
  }

  if (existing) {
    record.id = existing.id;
    await putRecord(STORE.medicines, record);
    await writeAudit("medicine_updated", { id: existing.id, name: record.name });
  } else {
    record.createdAt = new Date().toISOString();
    await addRecord(STORE.medicines, record);
    await writeAudit("medicine_created", { name: record.name });
  }

  closeModal("medicineModal");
  showToast("Medicine saved.");
  await refreshAll();

  if (typeof queueAutoSync === "function") {
    queueAutoSync();
  }
}

async function deleteMedicine(id) {
  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Not allowed.");
  }

  const med = await findLocalRecordById(STORE.medicines, id);

  if (!med) {
    return showToast("Medicine not found. Refresh and try again.");
  }

  if (!confirm(`Delete ${med.name}?`)) return;

  try {
    let deleted = false;

    if (typeof deleteEverywhere === "function" && navigator.onLine) {
      try {
        await deleteEverywhere(STORE.medicines, med.id);
        deleted = true;
      } catch (cloudError) {
        console.warn("Cloud delete failed, trying local delete:", cloudError);
      }
    }

    if (!deleted) {
      if (typeof deleteRecord !== "function") {
        throw new Error("Local delete function is missing. Check db.js is loaded before app.js.");
      }

      await deleteRecord(STORE.medicines, med.id);
    }

    await writeAudit("medicine_deleted", {
      id: med.id,
      name: med.name
    });

    showToast("Medicine deleted.");
    await refreshAll();

    if (typeof queueAutoSync === "function") {
      queueAutoSync();
    }
  } catch (error) {
    console.error("Delete medicine error:", error);
    showToast(error.message || "Medicine delete failed.");
  }
}

async function renderSuppliers() {
  const suppliers = await getAll(STORE.suppliers);
  const canEdit = requireRole(["Administrator", "Director"]);

  $("suppliersTable").innerHTML = suppliers.length ? suppliers.map(s => `
    <tr>
      <td><strong>${escapeHtml(s.name)}</strong></td>
      <td>${escapeHtml(s.phone || "")}</td>
      <td>${escapeHtml(s.email || "")}</td>
      <td>${escapeHtml(s.address || "")}</td>
      <td>
        ${canEdit ? `<button class="table-btn" data-action="edit-supplier" data-id="${s.id}">Edit</button>` : ""}
        ${canEdit ? `<button class="table-btn danger" data-action="delete-supplier" data-id="${s.id}">Delete</button>` : ""}
      </td>
    </tr>
  `).join("") : `<tr><td colspan="5">No suppliers yet.</td></tr>`;
}

async function openSupplierForm(id = null) {
  $("supplierForm").reset();
  $("supplierId").value = "";

  if (id) {
    const supplier = await findLocalRecordById(STORE.suppliers, id);

    if (!supplier) {
      return showToast("Supplier not found. Refresh and try again.");
    }

    $("supplierModalTitle").textContent = "Edit Supplier";
    $("supplierId").value = supplier.id;
    $("supplierName").value = supplier.name || "";
    $("supplierPhone").value = supplier.phone || "";
    $("supplierEmail").value = supplier.email || "";
    $("supplierAddress").value = supplier.address || "";
  } else {
    $("supplierModalTitle").textContent = "Add Supplier";
  }

  openModal("supplierModal");
}

async function renderDashboardMedicineSearch() {
  const medicines = await getAll(STORE.medicines);
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted && Number(b.quantity || 0) > 0);
  const query = ($("dashMedicineSearch")?.value || "").toLowerCase().trim();
  const canManagePricing = requireRole(["Administrator", "Director"]);

  const filtered = medicines
    .filter(med => {
      const medBatches = batches.filter(b => String(b.medicineId) === String(med.id));
      const batchStr = medBatches.map(b => b.batchNo || "").join(" ");
      const text = `${med.name} ${med.genericName} ${med.batchNo} ${batchStr}`.toLowerCase();
      return text.includes(query);
    })
    .slice(0, 10);

  const container = $("dashboardPriceResults");
  if (!container) return;

  if (!query) {
    container.innerHTML = `<div class="muted">Search a medicine name to see its prices.</div>`;
    return;
  }

  container.innerHTML = filtered.length ? filtered.map(med => {
    const medBatches = batches.filter(b => String(b.medicineId) === String(med.id));
    const batchDetails = medBatches.length
      ? `<div class="muted">Batches: ${medBatches.map(b => `${escapeHtml(b.batchNo)} (${Number(b.quantity)} @ ${formatMoney(b.retailPrice || med.sellingPrice)})`).join(", ")}</div>`
      : "";
    return `
      <div class="price-search-item">
        <strong>${escapeHtml(med.name)}</strong>
        <div>Retail: ${formatMoney(med.sellingPrice)}</div>
        ${canManagePricing ? `<div>Wholesale: ${formatMoney(med.wholesalePrice)}</div>` : ""}
        <div>Available Qty: ${Number(med.quantity || 0)}</div>
        ${batchDetails}
      </div>
    `;
  }).join("") : `<div class="muted">No medicine found.</div>`;
}

async function saveSupplier(event) {
  event.preventDefault();

  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Not allowed.");
  }

  const id = $("supplierId").value;
  const existing = id ? await findLocalRecordById(STORE.suppliers, id) : null;

  const record = {
    ...(existing || {}),
    name: $("supplierName").value.trim(),
    phone: $("supplierPhone").value.trim(),
    email: $("supplierEmail").value.trim(),
    address: $("supplierAddress").value.trim(),
    updatedAt: new Date().toISOString()
  };

  if (!record.name) {
    return showToast("Supplier name is required.");
  }

  if (existing) {
    record.id = existing.id;
    await putRecord(STORE.suppliers, record);
    await writeAudit("supplier_updated", { id: existing.id, name: record.name });
  } else {
    record.createdAt = new Date().toISOString();
    await addRecord(STORE.suppliers, record);
    await writeAudit("supplier_created", { name: record.name });
  }

  closeModal("supplierModal");
  showToast("Supplier saved.");
  await refreshAll();

  if (typeof queueAutoSync === "function") {
    queueAutoSync();
  }
}

async function deleteSupplier(id) {
  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Not allowed.");
  }

  const supplier = await findLocalRecordById(STORE.suppliers, id);

  if (!supplier) {
    return showToast("Supplier not found. Refresh and try again.");
  }

  if (!confirm(`Delete supplier ${supplier.name}?`)) return;

  try {
    await deleteEverywhere(STORE.suppliers, supplier.id);

    await writeAudit("supplier_deleted", {
      id: supplier.id,
      name: supplier.name
    });

    showToast("Supplier deleted.");
    await refreshAll();

    if (typeof queueAutoSync === "function") {
      queueAutoSync();
    }
  } catch (error) {
    console.error("Delete supplier error:", error);
    showToast(error.message || "Supplier delete failed.");
  }
}

async function addToCart() {
  const saleMedicineSelect = $("saleMedicineSelect");
  const saleBatchSelect = $("saleBatchSelect");
  const saleQtyInput = $("saleQty");
  const saleDiscountInput = $("saleDiscount");

  if (!saleMedicineSelect || !saleQtyInput || !saleDiscountInput) {
    showToast("Sales form is not ready yet.");
    return;
  }

  const medicineName = saleMedicineSelect.value.trim();
  const qty = Number(saleQtyInput.value || 0);
  const discount = Number(saleDiscountInput.value || 0);

  if (!medicineName || qty <= 0) {
    return showToast("Enter medicine name and quantity.");
  }

  const medicines = await getAll(STORE.medicines);
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted);

  const med = medicines.find(item =>
    String(item.name || "").trim().toLowerCase() === medicineName.toLowerCase()
  );

  const selectedBatchId = saleBatchSelect?.value || "";
  const chosenBatch = selectedBatchId
    ? batches.find(b => String(b.id) === String(selectedBatchId)) || null
    : null;

  const saleType = $("saleType")?.value || "retail";

  let effectivePrice = chosenBatch && Number(chosenBatch.retailPrice || 0) > 0
    ? Number(chosenBatch.retailPrice)
    : (med ? Number(med.sellingPrice || 0) : 0);

  let buyingPrice = chosenBatch && chosenBatch.buyingPrice !== undefined
    ? Number(chosenBatch.buyingPrice || 0)
    : (med ? Number(med.buyingPrice || 0) : 0);

  if (med && saleType === "wholesale") {
    effectivePrice = med.wholesalePrice
      ? Number(med.wholesalePrice)
      : Math.round(effectivePrice * 0.9);
  }

  if (!med && !chosenBatch || effectivePrice <= 0) {
    effectivePrice = Number(
      prompt(`Enter selling price for ${medicineName}:`) || 0
    );

    if (effectivePrice <= 0) {
      return showToast("Selling price is required.");
    }
  }

  if (!med && !chosenBatch) {
    buyingPrice = Number(
      prompt(`Enter buying price/cost for ${medicineName} (optional):`) || 0
    );
  }

  cart.push({
    medicineId: med ? med.id : (chosenBatch?.medicineId || null),
    batchId: chosenBatch ? chosenBatch.id : null,
    name: med ? med.name : (chosenBatch?.medicineName || medicineName),
    batchNo: chosenBatch ? chosenBatch.batchNo : (med?.batchNo || "Manual entry"),
    qty,
    sellingPrice: effectivePrice,
    buyingPrice,
    discount: Math.max(0, discount),
    saleType,
    manualEntry: !med && !chosenBatch,
    allowOutOfStock: true
  });

  if (saleMedicineSelect) saleMedicineSelect.value = "";
  if (saleBatchSelect) saleBatchSelect.innerHTML = `<option value="">Select medicine first</option>`;
  if (saleQtyInput) saleQtyInput.value = "";
  if (saleDiscountInput) saleDiscountInput.value = "";

  renderCart();
}

function renderCart() {
  $("cartTable").innerHTML = cart.length ? cart.map((item, index) => {
    const subtotal = item.qty * item.sellingPrice;
    const total = Math.max(0, subtotal - item.discount);
    return `
      <tr>
        <td><strong>${escapeHtml(item.name)}</strong><br><span class="muted">Batch ${escapeHtml(item.batchNo)}</span></td>
        <td>${item.qty}</td>
        <td>${formatMoney(item.sellingPrice)}</td>
        <td>${formatMoney(item.discount)}</td>
        <td>${formatMoney(total)}</td>
        <td><button class="table-btn danger" data-action="remove-cart" data-index="${index}">Remove</button></td>
      </tr>
    `;
  }).join("") : `<tr><td colspan="6">Cart is empty.</td></tr>`;

  const subtotal = cart.reduce((sum, item) => sum + (item.qty * item.sellingPrice), 0);
  const discount = cart.reduce((sum, item) => sum + item.discount, 0);
  const total = Math.max(0, subtotal - discount);

  $("cartSubtotal").textContent = formatMoney(subtotal);
  $("cartDiscount").textContent = formatMoney(discount);
  $("cartTotal").textContent = formatMoney(total);
}

function resetSaleEditState() {
  editingSaleId = null;
  const completeButton = $("completeSaleBtn");
  if (completeButton) {
    completeButton.textContent = "Complete Sale";
  }
  const note = $("saleEditNote");
  if (note) {
    note.textContent = "";
  }
}

async function editSale(id) {
  const sale = await findLocalRecordById(STORE.sales, id);

  if (!sale) {
    return showToast("Sale not found. Refresh and try again.");
  }

  editingSaleId = sale.id;
  cart = Array.isArray(sale.lines) ? sale.lines.map(line => ({ ...line })) : [];

  $("saleCustomer").value = sale.customerName || "";
  $("salePaymentMethod").value = sale.paymentMethod || "Cash";
  $("saleType").value = sale.saleType || "retail";

  const completeButton = $("completeSaleBtn");
  if (completeButton) {
    completeButton.textContent = "Update Sale";
  }

  const note = $("saleEditNote");
  if (note) {
    note.textContent = `Editing sale ${sale.receiptNo}`;
  }

  showPage("sales");
  renderCart();
}

async function viewSaleReceipt(id) {
  const sale = await findLocalRecordById(STORE.sales, id);

  if (!sale) {
    return showToast("Sale not found. Refresh and try again.");
  }

  showReceipt(sale);
}

async function renderSalesHistory() {
  const sales = (await getAll(STORE.sales)).filter(s => s && !s._deleted);
  const canDelete = requireRole(["Administrator", "Director"]);

  const rows = sales
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(sale => `
      <tr>
        <td>${escapeHtml(sale.receiptNo)}</td>
        <td>${escapeHtml(sale.customerName || "Walk-in customer")}</td>
        <td>${formatMoney(sale.total)}</td>
        <td>${formatDateDisplay(sale.createdAt)}</td>
        <td>
          <button class="table-btn" data-action="view-receipt" data-id="${sale.id}">Receipt</button>
          <button class="table-btn" data-action="edit-sale" data-id="${sale.id}">Edit</button>
          ${canDelete ? `<button class="table-btn danger" data-action="delete-sale" data-id="${sale.id}">Delete</button>` : ""}
        </td>
      </tr>
    `).join("");

  $("salesHistoryTable").innerHTML = rows || `<tr><td colspan="5">No sales recorded yet.</td></tr>`;
}

async function deleteSale(id) {
  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Only Administrator or Director can delete sales.");
  }

  const sale = await findLocalRecordById(STORE.sales, id);

  if (!sale) {
    return showToast("Sale not found. Refresh and try again.");
  }

  if (!confirm(`Delete sale ${sale.receiptNo}? This will return the sold stock back to inventory.`)) {
    return;
  }

  try {
    if (Array.isArray(sale.lines)) {
      for (const item of sale.lines) {
        await adjustBatchStock(
          item.batchId,
          item.medicineId,
          item.batchNo,
          Number(item.qty || 0),
          { medicineName: item.name }
        );
      }
    }

    await deleteEverywhere(STORE.sales, sale.id);

    await writeAudit("sale_deleted", {
      id: sale.id,
      receiptNo: sale.receiptNo,
      total: sale.total
    });

    if (String(editingSaleId) === String(sale.id)) {
      cart = [];
      resetSaleEditState();
      renderCart();
    }

    showToast("Sale deleted and stock restored.");
    await refreshAll();

    if (typeof queueAutoSync === "function") {
      queueAutoSync();
    }
  } catch (error) {
    console.error("Delete sale error:", error);
    showToast(error.message || "Sale delete failed.");
  }
}

async function completeSale() {
  if (!cart.length) {
    return showToast("Cart is empty.");
  }

  const subtotal = cart.reduce((sum, item) => {
    return sum + (Number(item.qty || 0) * Number(item.sellingPrice || 0));
  }, 0);

  const discount = cart.reduce((sum, item) => {
    return sum + Number(item.discount || 0);
  }, 0);

  const total = Math.max(0, subtotal - discount);

  const amountPaid = Number(
    prompt(`Grand total is ${formatMoney(total)}.\nEnter amount paid by customer:`) || 0
  );

  if (Number.isNaN(amountPaid) || amountPaid < total) {
    return showToast("Amount paid must be equal to or greater than total.");
  }

  const changeGiven = amountPaid - total;
  const saleType = $("saleType")?.value || "retail";

  let originalSale = null;

  if (editingSaleId) {
    originalSale = await findLocalRecordById(STORE.sales, editingSaleId);

    if (!originalSale) {
      resetSaleEditState();
      return showToast("Original sale not found.");
    }
  }

  const originalLines = editingSaleId && Array.isArray(originalSale?.lines)
    ? originalSale.lines
    : [];

  const profit = cart.reduce((sum, item) => {
    const itemRevenue = Math.max(
      0,
      (Number(item.qty || 0) * Number(item.sellingPrice || 0)) - Number(item.discount || 0)
    );

    const itemCost = Number(item.qty || 0) * Number(item.buyingPrice || 0);

    return sum + (itemRevenue - itemCost);
  }, 0);

  if (editingSaleId && originalLines.length) {
    for (const item of originalLines) {
      await adjustBatchStock(
        item.batchId,
        item.medicineId,
        item.batchNo,
        Number(item.qty || 0),
        { medicineName: item.name }
      );
    }
  }

  for (const item of cart) {
    await adjustBatchStock(
      item.batchId,
      item.medicineId,
      item.batchNo,
      -Number(item.qty || 0),
      { medicineName: item.name }
    );
  }

  const saleData = {
    ...(originalSale || {}),
    receiptNo: editingSaleId ? originalSale.receiptNo : `JD-${Date.now()}`,
    customerName: $("saleCustomer").value.trim() || "Walk-in customer",
    paymentMethod: $("salePaymentMethod").value,
    saleType,
    cashierId: currentUser.id,
    cashierName: editingSaleId
      ? (originalSale.cashierName || getReceiptCashierName(currentUser))
      : getReceiptCashierName(currentUser),
    subtotal,
    discount,
    total,
    amountPaid,
    changeGiven,
    profit,
    lines: cart.map(item => ({ ...item })),
    createdAt: editingSaleId ? originalSale.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (editingSaleId) {
    saleData.id = originalSale.id;

    await putRecord(STORE.sales, saleData);
    await writeAudit("sale_updated", {
      receiptNo: saleData.receiptNo,
      total,
      amountPaid,
      changeGiven
    });

    showReceipt(saleData);
    showToast("Sale updated.");
  } else {
    const saleId = await addRecord(STORE.sales, saleData);
    const savedSale = { ...saleData, id: saleId };

    await writeAudit("sale_completed", {
      receiptNo: saleData.receiptNo,
      total,
      amountPaid,
      changeGiven
    });

    showReceipt(savedSale);
    showToast(`Sale completed. Change: ${formatMoney(changeGiven)}`);
  }

  cart = [];
  $("saleCustomer").value = "";
  resetSaleEditState();
  renderCart();

  await refreshAll();

  if (typeof queueAutoSync === "function") {
    queueAutoSync();
  }
}

function showReceipt(sale) {
  currentReceiptSale = sale;
  const displayCashier =
    currentUser?.name ||
    sale.cashierName ||
    currentUser?.role ||
    "System User";
  const subtotal = Number(sale.subtotal || sale.total || 0);
  const discount = Number(sale.discount || 0);
  const total = Number(sale.total || 0);
  const amountPaid = Number(sale.amountPaid || 0);
  const changeGiven = Number(sale.changeGiven || 0);
  const receiptBadge = sale.printedAt ? `<br><span class="badge info">Reprint</span>` : "";

  $("receiptContent").innerHTML = `
    <img src="${BRAND.logo}" class="receipt-watermark" alt="" />

    <div class="receipt-inner">
      <div class="receipt-brand-header">
        <h2>${BRAND.name}</h2>
        <p>${BRAND.tagline}</p>
        <div class="receipt-contact-line">
          Tel: ${BRAND.phone}
        </div>
      </div>

      <div class="receipt-title">Sales Receipt${receiptBadge}</div>

      <div class="receipt-meta-grid">
        <div>
          <strong>Receipt No.:</strong>
          <span>${escapeHtml(sale.receiptNo)}</span>
        </div>

        <div>
          <strong>Cashier:</strong>
          <span>${escapeHtml(displayCashier)}</span>
        </div>

        <div>
          <strong>Date:</strong>
          <span>${formatDateDisplay(sale.createdAt)}</span>
        </div>

        <div>
          <strong>Payment:</strong>
          <span>${escapeHtml(sale.paymentMethod)}</span>
        </div>

        <div>
          <strong>Time:</strong>
          <span>${new Date(sale.createdAt).toLocaleTimeString()}</span>
        </div>

        <div>
          <strong>Customer:</strong>
          <span>${escapeHtml(sale.customerName)}</span>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Item</th>
            <th>Qty</th>
            <th>Unit Price</th>
            <th>Total</th>
          </tr>
        </thead>

        <tbody>
          ${sale.lines.map((item, index) => `
            <tr>
              <td>${index + 1}</td>
              <td>${escapeHtml(item.name)}${item.batchNo ? ` <span class="muted">(${escapeHtml(item.batchNo)})</span>` : ""}</td>
              <td>${item.qty}</td>
              <td>${formatMoney(item.sellingPrice)}</td>
              <td>${formatMoney((item.qty * item.sellingPrice) - item.discount)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>

      <div class="receipt-total-box">

        <div class="receipt-total-line">
          <span>Discount</span>
          <strong>${formatMoney(discount)}</strong>
        </div>

        <div class="receipt-total-line">
          <span>Amount Paid</span>
          <strong>${formatMoney(amountPaid)}</strong>
        </div>

        <div class="receipt-total-line">
          <span>Change</span>
          <strong>${formatMoney(changeGiven)}</strong>
        </div>

        <div class="receipt-total-line grand">
          <span>Grand Total</span>
          <strong>${formatMoney(total)}</strong>
        </div>
      </div>

      <div class="receipt-footer-note">
        ${BRAND.receiptTagline}
        <span>${BRAND.address}</span>
      </div>
    </div>
  `;

  openModal("receiptModal");
}

async function renderPurchaseHistory() {
  const purchases = (await getAll(STORE.purchases))
    .filter(purchase => {
      return purchase?._deleted !== true && String(purchase?._deleted).toLowerCase() !== "true";
    });

  const suppliers = await getAll(STORE.suppliers);

  const sorted = purchases.sort((a, b) => {
    const dateA = new Date(toIsoDate(a.purchaseDate) || a.createdAt || 0);
    const dateB = new Date(toIsoDate(b.purchaseDate) || b.createdAt || 0);
    return dateB - dateA;
  });

  const rows = [];

  for (const purchase of sorted) {
    const supplier = suppliers.find(item => String(item.id) === String(purchase.supplierId));
    const lines = Array.isArray(purchase.lines) && purchase.lines.length ? purchase.lines : [{}];

    for (const line of lines) {
      rows.push(`
        <tr>
          <td>${escapeHtml(purchase.invoiceNo || "")}</td>
          <td>${escapeHtml(supplier?.name || "No supplier")}</td>
          <td>${escapeHtml(formatDateDisplay(purchase.purchaseDate || purchase.createdAt))}</td>
          <td>${escapeHtml(line.name || "")}</td>
          <td>${escapeHtml(line.batchNo || "")}</td>
          <td>${escapeHtml(formatDateDisplay(line.expiryDate || ""))}</td>
          <td>${Number(line.qty || 0)}</td>
          <td>${formatMoney(line.unitCost || 0)}</td>
          <td>${formatMoney(line.retailPrice || 0)}</td>
          <td>${formatMoney(Number(line.qty || 0) * Number(line.unitCost || 0))}</td>
          <td>${formatMoney(purchase.total || 0)}</td>
          <td>
            <button class="table-btn" data-action="view-purchase" data-id="${purchase.id}">View</button>
            <button class="table-btn" data-action="edit-purchase" data-id="${purchase.id}">Edit</button>
            <button class="table-btn danger" data-action="delete-purchase" data-id="${purchase.id}">Delete</button>
          </td>
        </tr>
      `);
    }
  }

  if ($("purchasesHistoryTable")) {
    $("purchasesHistoryTable").innerHTML = rows.length
      ? rows.join("")
      : `<tr><td colspan="12">No saved purchases yet.</td></tr>`;
  }
}

async function viewPurchaseInvoice(id) {
  const purchase = await findLocalRecordById(STORE.purchases, id);

  if (!purchase) {
    return showToast("Purchase invoice not found. Refresh and try again.");
  }

  const suppliers = await getAll(STORE.suppliers);
  const supplier = suppliers.find(item => String(item.id) === String(purchase.supplierId));
  const lines = Array.isArray(purchase.lines) ? purchase.lines : [];

  $("purchaseInvoiceContent").innerHTML = `
    <div class="form-grid three" style="margin-bottom: 14px;">
      <div><strong>Invoice No.:</strong><br>${escapeHtml(purchase.invoiceNo || "")}</div>
      <div><strong>Supplier:</strong><br>${escapeHtml(supplier?.name || "Not set")}</div>
      <div><strong>Purchase Date:</strong><br>${escapeHtml(formatDateDisplay(purchase.purchaseDate || purchase.createdAt))}</div>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Medicine</th>
            <th>Batch</th>
            <th>Expiry</th>
            <th>Qty</th>
            <th>Buying Price</th>
            <th>Retail Price</th>
            <th>Line Total</th>
          </tr>
        </thead>
        <tbody>
          ${lines.length ? lines.map(line => `
            <tr>
              <td><strong>${escapeHtml(line.name || "")}</strong></td>
              <td>${escapeHtml(line.batchNo || "")}</td>
              <td>${escapeHtml(formatDateDisplay(line.expiryDate || ""))}</td>
              <td>${Number(line.qty || 0)}</td>
              <td>${formatMoney(line.unitCost || 0)}</td>
              <td>${formatMoney(line.retailPrice || 0)}</td>
              <td>${formatMoney(Number(line.qty || 0) * Number(line.unitCost || 0))}</td>
            </tr>
          `).join("") : `<tr><td colspan="7">No invoice items.</td></tr>`}
        </tbody>
      </table>
    </div>
    <div class="checkout-line total">
      <span>Invoice Total</span>
      <strong>${formatMoney(purchase.total || 0)}</strong>
    </div>
  `;

  const modalEditBtn = $("modalEditPurchaseBtn");
  if (modalEditBtn) {
    modalEditBtn.dataset.purchaseId = purchase.id;
  }

  openModal("purchaseInvoiceModal");
}

async function editPurchase(id) {
  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Not allowed.");
  }

  await populateSupplierOptions();
  await populateMedicineOptions();

  const purchase = await findLocalRecordById(STORE.purchases, id);

  if (!purchase) {
    return showToast("Purchase not found. Refresh and try again.");
  }

  editingPurchaseId = purchase.id;

  $("purchaseSupplierSelect").value = String(purchase.supplierId || "");
  $("purchaseInvoice").value = purchase.invoiceNo || "";
  $("purchaseDate").value = formatDateDisplay(purchase.purchaseDate || purchase.createdAt || "");

  purchaseLines = Array.isArray(purchase.lines)
    ? purchase.lines.map(line => ({ ...line }))
    : [];

  $("purchaseMedicineSelect").value = "";
  $("purchaseBatchNo").value = "";
  $("purchaseExpiryDate").value = "";
  $("purchaseQty").value = "";
  $("purchaseCost").value = "";
  $("purchaseRetailPrice").value = "";

  renderPurchaseLines();

  const btn = $("completePurchaseBtn");
  if (btn) {
    btn.textContent = "Update Purchase";
  }

  showPage("purchases");

  setTimeout(() => {
    $("purchaseInvoice")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 100);

  showToast("Purchase loaded for editing.");
}

async function deletePurchase(id) {
  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Not allowed.");
  }

  const purchase = await findLocalRecordById(STORE.purchases, id);

  if (!purchase) {
    return showToast("Purchase not found. Refresh and try again.");
  }

  if (!confirm(`Delete purchase ${purchase.invoiceNo}? This will reduce stock.`)) {
    return;
  }

  try {
    if (Array.isArray(purchase.lines)) {
      for (const line of purchase.lines) {
        await adjustBatchStock(
          line.batchId,
          line.medicineId,
          line.batchNo,
          -Number(line.qty || 0),
          { medicineName: line.name }
        );
      }
    }

    if (typeof deleteEverywhere === "function" && navigator.onLine) {
      try {
        await deleteEverywhere(STORE.purchases, purchase.id);
      } catch (cloudError) {
        console.warn("Cloud delete failed, marking local purchase deleted:", cloudError);
      }
    }

    const deletedPurchase = {
      ...purchase,
      _deleted: true,
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await putRecord(STORE.purchases, deletedPurchase);

    await writeAudit("purchase_deleted", {
      id: purchase.id,
      invoiceNo: purchase.invoiceNo,
      total: purchase.total
    });

    showToast("Purchase deleted and stock adjusted.");

    await renderPurchaseHistory();
    await renderInventory();
    await renderDashboard();
    await populateMedicineOptions();

    if (typeof queueAutoSync === "function") {
      queueAutoSync();
    }
  } catch (error) {
    console.error("Delete purchase error:", error);
    showToast(error.message || "Purchase delete failed.");
  }
}

function renderPurchaseLines() {
  $("purchaseLinesTable").innerHTML = purchaseLines.length ? purchaseLines.map((item, index) => `
    <tr>
      <td><strong>${escapeHtml(item.name)}</strong></td>
      <td>${escapeHtml(item.batchNo)}</td>
      <td>${escapeHtml(formatDateDisplay(item.expiryDate))}</td>
      <td>${item.qty}</td>
      <td>${formatMoney(item.unitCost)}</td>
      <td>${formatMoney(item.retailPrice || 0)}</td>
      <td>${formatMoney(item.qty * item.unitCost)}</td>
      <td><button class="table-btn danger" data-action="remove-purchase-line" data-index="${index}">Remove</button></td>
    </tr>
  `).join("") : `<tr><td colspan="8">No purchase lines.</td></tr>`;

  const total = purchaseLines.reduce((sum, item) => sum + (item.qty * item.unitCost), 0);

  $("purchaseTotal").textContent = formatMoney(total);
}

async function addPurchaseLine() {
  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Only Admin or Pharmacist can add purchases.");
  }

  const medicineName = $("purchaseMedicineSelect").value.trim();
  const batchNo = $("purchaseBatchNo").value.trim();
  const expiryDate = normalizeDateInput($("purchaseExpiryDate").value);
  const qty = Number($("purchaseQty").value || 0);
  const unitCost = Number($("purchaseCost").value || 0);
  const retailPrice = Number($("purchaseRetailPrice").value || 0);

  if (!medicineName || !batchNo || !expiryDate || qty <= 0 || unitCost < 0 || retailPrice < 0) {
    return showToast("Enter medicine, batch number, expiry date, quantity, buying price, and retail price.");
  }

  const medicines = await getAll(STORE.medicines);

  const existingMedicine = medicines.find(med =>
    String(med.name || "").trim().toLowerCase() === medicineName.toLowerCase()
  );

  purchaseLines.push({
    medicineId: existingMedicine ? existingMedicine.id : null,
    batchId: null,
    name: existingMedicine ? existingMedicine.name : medicineName,
    isNewMedicine: !existingMedicine,
    batchNo,
    expiryDate,
    qty,
    unitCost,
    retailPrice
  });

  $("purchaseMedicineSelect").value = "";
  $("purchaseBatchNo").value = "";
  $("purchaseExpiryDate").value = "";
  $("purchaseQty").value = "";
  $("purchaseCost").value = "";
  $("purchaseRetailPrice").value = "";

  renderPurchaseLines();
}

async function completePurchase() {
  if (!requireRole(["Administrator", "Director"])) {
    return showToast("Not allowed.");
  }

  if (!purchaseLines.length) {
    return showToast("No purchase lines.");
  }

  const supplierId = Number($("purchaseSupplierSelect").value || 0);
  const invoiceNo = $("purchaseInvoice").value.trim() || `PINV-${Date.now()}`;
  const purchaseDate = normalizeDateInput(
    $("purchaseDate").value || formatDateDisplay(new Date().toISOString())
  );

  const total = purchaseLines.reduce((sum, item) => {
    return sum + (Number(item.qty || 0) * Number(item.unitCost || 0));
  }, 0);

  let originalPurchase = null;

  if (editingPurchaseId) {
    originalPurchase = await findLocalRecordById(STORE.purchases, editingPurchaseId);

    if (!originalPurchase) {
      editingPurchaseId = null;
      return showToast("Original purchase not found.");
    }

    if (Array.isArray(originalPurchase.lines)) {
      for (const oldLine of originalPurchase.lines) {
        await adjustBatchStock(
          oldLine.batchId,
          oldLine.medicineId,
          oldLine.batchNo,
          -Number(oldLine.qty || 0),
          { medicineName: oldLine.name }
        );
      }
    }
  }

  for (const line of purchaseLines) {
    let med = line.medicineId
      ? await findLocalRecordById(STORE.medicines, line.medicineId)
      : null;

    if (!med) {
      const medicines = await getAll(STORE.medicines);

      med = medicines.find(item =>
        String(item.name || "").trim().toLowerCase() ===
        String(line.name || "").trim().toLowerCase()
      );
    }

    if (!med) {
      const newMedicineData = {
        name: line.name,
        genericName: "",
        category: "",
        quantity: 0,
        buyingPrice: Number(line.unitCost || 0),
        sellingPrice: Number(line.retailPrice || 0),
        wholesalePrice: 0,
        reorderLevel: 5,
        batchNo: line.batchNo,
        expiryDate: line.expiryDate,
        supplierId: supplierId || "",
        notes: "Created from purchase entry",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const newMedicineId = await addRecord(STORE.medicines, newMedicineData);
      med = await findLocalRecordById(STORE.medicines, newMedicineId);

      if (!med) {
        return showToast(`Could not create medicine: ${line.name}`);
      }
    }

    const updatedBatch = await adjustBatchStock(
      line.batchId,
      med.id,
      line.batchNo,
      Number(line.qty || 0),
      {
        medicineName: med.name,
        expiryDate: line.expiryDate,
        unitCost: Number(line.unitCost || 0),
        retailPrice: Number(line.retailPrice || 0),
        supplierId,
        invoiceNo,
        purchaseDate
      }
    );

    line.medicineId = med.id;
    if (updatedBatch) {
      line.batchId = updatedBatch.id;
    }
  }

  const purchaseData = {
    ...(originalPurchase || {}),
    supplierId,
    invoiceNo,
    purchaseDate,
    total,
    lines: purchaseLines.map(line => ({ ...line })),
    createdBy: originalPurchase?.createdBy || currentUser.id,
    createdByName: originalPurchase?.createdByName || currentUser.name,
    createdAt: originalPurchase?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (editingPurchaseId) {
    purchaseData.id = originalPurchase.id;
    await putRecord(STORE.purchases, purchaseData);
    await writeAudit("purchase_updated", { invoiceNo, total });
    showToast("Purchase updated and batch stock adjusted.");
  } else {
    await addRecord(STORE.purchases, purchaseData);
    await writeAudit("purchase_saved", { invoiceNo, total });
    showToast("Purchase saved and batch stock updated.");
  }

  editingPurchaseId = null;

  const btn = $("completePurchaseBtn");
  if (btn) {
    btn.textContent = "Save Purchase";
  }

  purchaseLines = [];
  $("purchaseInvoice").value = "";
  $("purchaseDate").value = "";

  renderPurchaseLines();
  await refreshAll();

  if (typeof queueAutoSync === "function") {
    queueAutoSync();
  }
}

async function renderMonthlySales() {
  const tbody = $("monthlySalesTable");
  if (!tbody) return;

  const sales = (await getAll(STORE.sales)).filter(s => s && !s._deleted);
  const monthMap = new Map();

  for (const sale of sales) {
    const iso = toIsoDate(sale.createdAt) || String(sale.createdAt || "").slice(0, 10);
    const key = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(0, 7) : "Unknown";

    if (!monthMap.has(key)) {
      let label = key;
      if (/^\d{4}-\d{2}$/.test(key)) {
        const [y, m] = key.split("-").map(Number);
        label = new Date(y, m - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
      }
      monthMap.set(key, { key, label, count: 0, total: 0, profit: 0 });
    }

    const entry = monthMap.get(key);
    entry.count += 1;
    entry.total += Number(sale.total || 0);
    entry.profit += Number(sale.profit || 0);
  }

  const rows = Array.from(monthMap.values()).sort((a, b) => b.key.localeCompare(a.key));

  tbody.innerHTML = rows.length ? rows.map(r => `
    <tr>
      <td><strong>${escapeHtml(r.label)}</strong></td>
      <td>${r.count}</td>
      <td>${formatMoney(r.total)}</td>
      <td>${formatMoney(r.profit)}</td>
    </tr>
  `).join("") : `<tr><td colspan="4">No monthly sales recorded yet.</td></tr>`;
}

async function renderReports() {
  const reportDate = $("reportDate").value || todayISO();
  $("reportDate").value = reportDate;
  if ($("reportIdText")) {
    $("reportIdText").textContent = `SR-${reportDate.replaceAll("-", "")}`;
  }

  if ($("reportGeneratedOnText")) {
    $("reportGeneratedOnText").textContent = new Date().toLocaleString();
  }

  if ($("reportGeneratedByText")) {
    $("reportGeneratedByText").textContent = currentUser ? currentUser.name : "System User";
  }

  const medicines = await getAll(STORE.medicines);
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted);
  const sales = (await getAll(STORE.sales)).filter(s => s && !s._deleted);
  const selectedSales = sales.filter(sale => isSameDay(sale.createdAt, reportDate));
  const salesTotal = selectedSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const profitTotal = selectedSales.reduce((sum, sale) => sum + Number(sale.profit || 0), 0);

  const lowStock = medicines.filter(med => Number(med.quantity || 0) <= Number(med.reorderLevel || 5));
  const expiryPool = batches.length ? batches : medicines;
  const expired = expiryPool.filter(item => item.expiryDate && daysUntil(item.expiryDate) < 0);
  const expiring = expiryPool.filter(item => item.expiryDate && daysUntil(item.expiryDate) >= 0 && daysUntil(item.expiryDate) <= 90);

  $("reportSalesTotal").textContent = formatMoney(salesTotal);
  $("reportProfitTotal").textContent = formatMoney(profitTotal);
  $("reportLowStock").textContent = lowStock.length;
  $("reportExpired").textContent = expired.length;

  $("reportSalesTable").innerHTML = selectedSales.length ? selectedSales.map(sale => `
    <tr>
      <td>${escapeHtml(sale.receiptNo || "N/A")}</td>
      <td>${escapeHtml(sale.customerName || "Walk-in")}</td>
      <td>${formatMoney(sale.total)}</td>
      <td>${formatMoney(sale.profit)}</td>
      <td>${new Date(sale.createdAt).toLocaleTimeString()}</td>
    </tr>
  `).join("") : `<tr><td colspan="5">No sales for selected date.</td></tr>`;

  const alerts = [
    ...expired.map(item => ({
      id: `exp-${item.id}`,
      name: item.medicineName || item.name || "Unnamed",
      batchNo: item.batchNo || "",
      qty: Number(item.quantity || 0),
      expiryDate: item.expiryDate,
      status: "Expired",
      badge: "danger"
    })),
    ...expiring.map(item => ({
      id: `soon-${item.id}`,
      name: item.medicineName || item.name || "Unnamed",
      batchNo: item.batchNo || "",
      qty: Number(item.quantity || 0),
      expiryDate: item.expiryDate,
      status: "Expiring",
      badge: "warning"
    })),
    ...lowStock.map(med => ({
      id: `low-${med.id}`,
      name: med.name || "Unnamed",
      batchNo: med.batchNo || "",
      qty: Number(med.quantity || 0),
      expiryDate: med.expiryDate,
      status: "Low stock",
      badge: "warning"
    }))
  ].filter((item, index, self) => index === self.findIndex(x => x.id === item.id));

  $("reportAlertsTable").innerHTML = alerts.length ? alerts.map(item => `
    <tr>
      <td>${escapeHtml(item.name)}${item.batchNo ? ` <span class="muted">(${escapeHtml(item.batchNo)})</span>` : ""}</td>
      <td>${item.qty}</td>
      <td>${escapeHtml(formatDateDisplay(item.expiryDate) || "N/A")}</td>
      <td><span class="badge ${item.badge}">${escapeHtml(item.status)}</span></td>
    </tr>
  `).join("") : `<tr><td colspan="4">No low stock or expiry alerts.</td></tr>`;

  await renderMonthlySales();
}

async function exportSalesCsv() {
  const sales = (await getAll(STORE.sales)).filter(s => s && !s._deleted);
  const rows = [["Receipt", "Customer", "Payment", "Subtotal", "Discount", "Total", "Profit", "Cashier", "Sale Type", "Date"]];
  sales.forEach(sale => {
    rows.push([
      sale.receiptNo,
      sale.customerName,
      sale.paymentMethod,
      sale.subtotal,
      sale.discount,
      sale.total,
      sale.profit,
      sale.cashierName,
      sale.saleType || "retail",
      sale.createdAt
    ]);
  });
  downloadFile(`my-rx-sales-${todayISO()}.csv`, rows.map(row => row.map(cell => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n"), "text/csv");
}

async function exportPurchasesCsv() {
  const purchases = (await getAll(STORE.purchases)).filter(p => p && !p._deleted);
  const suppliers = await getAll(STORE.suppliers);
  const rows = [["Invoice", "Supplier", "Total Cost", "Created By", "Created By Name", "Date"]];
  purchases.forEach(purchase => {
    const supplier = suppliers.find(s => Number(s.id) === Number(purchase.supplierId));
    rows.push([
      purchase.invoiceNo,
      supplier ? supplier.name : "Unknown",
      purchase.total,
      purchase.createdBy,
      purchase.createdByName,
      purchase.createdAt
    ]);
  });
  downloadFile(`my-rx-purchases-${todayISO()}.csv`, rows.map(row => row.map(cell => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n"), "text/csv");
}

async function renderUsers() {
  if (!requireRole(["Administrator", "Director"])) return;
  const users = await getAll(STORE.users);
  $("usersTable").innerHTML = users.map(user => `
    <tr>
      <td><strong>${escapeHtml(user.name)}</strong></td>
      <td>${escapeHtml(user.email)}</td>
      <td><span class="badge info">${escapeHtml(user.role)}</span></td>
      <td><span class="badge ${user.isActive ? "success" : "danger"}">${user.isActive ? "Active" : "Inactive"}</span></td>
      <td>
        <button class="table-btn" data-action="edit-user" data-id="${user.id}">Edit</button>
        ${Number(user.id) !== Number(currentUser.id) ? `<button class="table-btn danger" data-action="delete-user" data-id="${user.id}">Delete</button>` : ""}
      </td>
    </tr>
  `).join("");
}

async function openUserForm(id = null) {
  if (!requireRole(["Administrator", "Director"])) return showToast("Only Admin can manage users.");
  $("userForm").reset();
  $("userId").value = "";

  if (id) {
    const user = await findLocalRecordById(STORE.users, id);
    if (!user) return showToast("User not found.");

    $("userModalTitle").textContent = "Edit User";
    $("userId").value = user.id;
    $("userName").value = user.name;
    $("userEmail").value = user.email;
    $("userRole").value = user.role;
    $("userActive").value = String(Boolean(user.isActive));

    const passwordInput = $("userPassword");
    passwordInput.value = "";
    passwordInput.placeholder = user.passwordHash ? "•••••••• (Password set - leave blank to keep)" : "No password set";
  } else {
    $("userModalTitle").textContent = "Add User";
    $("userPassword").placeholder = "Required for new user";
  }

  openModal("userModal");
}

async function saveUser(event) {
  event.preventDefault();
  if (!requireRole(["Administrator", "Director"])) return showToast("Only Admin can save users.");

  const id = $("userId").value;
  const existing = id ? await findLocalRecordById(STORE.users, id) : null;
  const password = $("userPassword").value;

  if (!id && !password) return showToast("Password is required for new user.");

  const record = {
    ...(existing || {}),
    name: $("userName").value.trim(),
    email: $("userEmail").value.trim().toLowerCase(),
    role: $("userRole").value,
    isActive: $("userActive").value === "true",
    updatedAt: new Date().toISOString()
  };

  if (password) record.passwordHash = simpleHash(password);

  if (existing) {
    record.id = existing.id;
    await putRecord(STORE.users, record);
  } else {
    await addRecord(STORE.users, { ...record, createdAt: new Date().toISOString() });
  }

  await writeAudit(id ? "user_updated" : "user_created", { email: record.email, role: record.role });
  closeModal("userModal");
  showToast("User saved.");
  await refreshAll();

  if (typeof queueAutoSync === "function") {
    queueAutoSync();
  }
}

async function deleteUser(id) {
  if (!requireRole(["Administrator", "Director"])) return showToast("Only Admin can delete users.");
  if (Number(id) === Number(currentUser.id)) return showToast("You cannot delete your own user while logged in.");

  const user = await findLocalRecordById(STORE.users, id);
  if (!user) return showToast("User not found.");

  if (!confirm(`Delete user ${user.name}?`)) return;

  try {
    await deleteEverywhere(STORE.users, user.id);
    await writeAudit("user_deleted", { id: user.id, email: user.email });

    showToast("User deleted.");
    await refreshAll();

    if (typeof queueAutoSync === "function") {
      queueAutoSync();
    }
  } catch (error) {
    console.error("Delete user error:", error);
    showToast(error.message || "User delete failed.");
  }
}

function downloadFile(filename, content, type = "application/json") {
  const blob = new Blob([content], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function safeDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}

function safeTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString();
}

function reportStyles() {
  return `
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: #f8fafc;
        color: #0f172a;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 12px;
        line-height: 1.45;
      }
      .report-page {
        position: relative;
        width: 100%;
        max-width: 1120px;
        margin: 0 auto;
        background: #ffffff;
        padding: 28px;
        overflow: hidden;
      }
      .report-watermark {
        position: absolute;
        width: 42%;
        max-width: 420px;
        opacity: 0.045;
        top: 48%;
        left: 50%;
        transform: translate(-50%, -50%);
        z-index: 0;
        pointer-events: none;
      }
      .report-page > *:not(.report-watermark) { position: relative; z-index: 1; }
      .report-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 24px;
        border-bottom: 3px solid #0057b8;
        padding-bottom: 16px;
        margin-bottom: 22px;
      }
      .brand { display: flex; align-items: center; gap: 12px; }
      .brand-logo-img { width: 58px; height: 58px; object-fit: contain; border-radius: 12px; background: #ffffff; }
      .brand h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; color: #0057b8; text-transform: uppercase; }
      .brand p { margin: 3px 0 0; color: #0b8f2a; font-weight: 700; }
      .report-meta {
        text-align: right;
        color: #334155;
        font-size: 11px;
        border: 1px solid #bfdbfe;
        border-radius: 10px;
        padding: 10px;
        background: #f8fbff;
      }
      .report-title { margin-bottom: 18px; }
      .report-title h2 { margin: 0 0 4px; font-size: 22px; color: #0057b8; text-transform: uppercase; }
      .report-title p { margin: 0; color: #64748b; }
      .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0 22px; }
      .summary-card {
        border: 1px solid #bfdbfe;
        border-left: 4px solid #0057b8;
        padding: 11px 12px;
        background: rgba(248, 251, 255, 0.92);
        border-radius: 10px;
      }
      .summary-card span { display: block; color: #64748b; font-size: 10px; text-transform: uppercase; font-weight: 700; letter-spacing: 0.04em; }
      .summary-card strong { display: block; margin-top: 5px; font-size: 16px; color: #0057b8; }
      .section { margin-top: 20px; page-break-inside: avoid; }
      .section h3 { margin: 0 0 8px; font-size: 15px; color: #0057b8; border-bottom: 1px solid #bfdbfe; padding-bottom: 6px; text-transform: uppercase; }
      .info-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 16px; }
      .info-box { border: 1px solid #e2e8f0; padding: 9px; background: rgba(248, 250, 252, 0.92); border-radius: 8px; }
      .info-box span { display: block; color: #64748b; font-size: 10px; text-transform: uppercase; font-weight: 700; }
      .info-box strong { display: block; margin-top: 4px; color: #0f172a; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; page-break-inside: auto; background: rgba(255, 255, 255, 0.92); }
      thead { display: table-header-group; }
      tr { page-break-inside: avoid; }
      th {
        background: #0057b8;
        color: #ffffff;
        text-align: left;
        padding: 8px;
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        border: 1px solid #0057b8;
      }
      td { padding: 8px; border: 1px solid #bfdbfe; vertical-align: top; }
      tbody tr:nth-child(even) { background: rgba(248, 251, 255, 0.75); }
      .text-right { text-align: right; }
      .status { font-weight: 700; }
      .status-danger { color: #b91c1c; }
      .status-warning { color: #b45309; }
      .status-success { color: #15803d; }
      .empty-box { border: 1px dashed #cbd5e1; background: rgba(248, 250, 252, 0.92); padding: 14px; color: #64748b; border-radius: 8px; }
      .totals-box { width: 320px; margin-left: auto; margin-top: 14px; border: 1px solid #bfdbfe; background: rgba(255, 255, 255, 0.92); }
      .total-line { display: flex; justify-content: space-between; gap: 12px; padding: 9px 11px; border-bottom: 1px solid #e2e8f0; }
      .total-line:last-child { border-bottom: none; font-weight: 800; font-size: 14px; background: #eaf3ff; color: #0057b8; }
      .approval-box { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 26px; }
      .approval-box div { border: 1px solid #bfdbfe; padding: 12px; border-radius: 10px; }
      .approval-line { display: block; border-bottom: 1px solid #0f172a; height: 24px; margin-top: 10px; }
      .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #bfdbfe; color: #64748b; font-size: 10px; display: flex; justify-content: space-between; gap: 18px; }
      @media print {
        @page {
          size: 80mm auto !important;
          margin: 0 !important;
        }
      
        #receiptModal,
        .receipt-card,
        .receipt-content {
          width: 80mm !important;
          max-width: 80mm !important;
          margin: 0 auto !important;
        }
      
        .receipt-content {
          padding: 4mm !important;
        }
      }
    </style>
  `;
}

function reportShell(title, subtitle, bodyHtml) {
  const printedBy = currentUser
    ? `${escapeHtml(currentUser.name)} (${escapeHtml(currentUser.role)})`
    : "Unknown user";

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${escapeHtml(title)}</title>
      ${reportStyles()}
    </head>

    <body>
      <main class="report-page">
        <img src="${BRAND.logo}" class="report-watermark" alt="" />

        <header class="report-header">
          <div class="brand">
            <img src="${BRAND.logo}" class="brand-logo-img" alt="${BRAND.name}" />
            <div>
              <h1>${BRAND.name}</h1>
              <p>${BRAND.tagline}</p>
            </div>
          </div>

          <div class="report-meta">
            <strong>Generated:</strong> ${safeDateTime(new Date().toISOString())}<br>
            <strong>Printed By:</strong> ${printedBy}<br>
            <strong>Address:</strong> ${BRAND.address}<br>
            <strong>Phone:</strong> ${BRAND.phone}
          </div>
        </header>

        <section class="report-title">
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(subtitle || "")}</p>
        </section>

        ${bodyHtml}

        <section class="approval-box">
          <div>
            <strong>Approved By:</strong>
            <span class="approval-line"></span>
          </div>
          <div>
            <strong>Date:</strong>
            <span class="approval-line"></span>
          </div>
        </section>

        <footer class="footer">
          <span>Generated by ${BRAND.name}</span>
          <span>${BRAND.email}</span>
        </footer>
      </main>
    </body>
    </html>
  `;
}

function summaryCard(label, value) {
  return `
    <div class="summary-card">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </div>
  `;
}

function infoBox(label, value) {
  return `
    <div class="info-box">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </div>
  `;
}

function makeTable(headers, rows, emptyMessage = "No records found.") {
  if (!rows.length) {
    return `<div class="empty-box">${escapeHtml(emptyMessage)}</div>`;
  }

  return `
    <table>
      <thead>
        <tr>
          ${headers.map(header => `<th>${escapeHtml(header)}</th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${rows.join("")}
      </tbody>
    </table>
  `;
}

function medicineStatus(med) {
  const d = daysUntil(med.expiryDate);
  const isLow = Number(med.quantity) <= Number(med.reorderLevel || 5);

  if (d < 0 && isLow) return { label: "Expired + Low Stock", className: "status-danger" };
  if (d < 0) return { label: "Expired", className: "status-danger" };
  if (d <= 90 && isLow) return { label: "Expiring Soon + Low Stock", className: "status-warning" };
  if (d <= 90) return { label: "Expiring Soon", className: "status-warning" };
  if (isLow) return { label: "Low Stock", className: "status-warning" };

  return { label: "OK", className: "status-success" };
}

function printHtmlDocument(html) {
  const frame = document.createElement("iframe");

  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";

  document.body.appendChild(frame);

  const frameWindow = frame.contentWindow;
  const frameDocument = frameWindow.document;

  frameDocument.open();
  frameDocument.write(html);
  frameDocument.close();

  const removeFrame = () => {
    setTimeout(() => {
      if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
    }, 800);
  };

  frameWindow.addEventListener("afterprint", removeFrame);

  setTimeout(() => {
    frameWindow.focus();
    frameWindow.print();
  }, 300);

  setTimeout(removeFrame, 8000);
}

async function buildDashboardReport() {
  try {
    const stats = await getDashboardStats();

    const alerts = [
      ...stats.expired.map(item => ({
        medicine: item.medicineName || item.name || "Medicine",
        batch: item.batchNo || "",
        detail: item.expiryDate ? `Expired on ${formatDateDisplay(item.expiryDate)}` : "Expired",
        status: "Expired"
      })),
      ...stats.expiring.map(item => ({
        medicine: item.medicineName || item.name || "Medicine",
        batch: item.batchNo || "",
        detail: item.expiryDate ? `Expires on ${formatDateDisplay(item.expiryDate)}` : "Expiring Soon",
        status: "Expiring Soon"
      })),
      ...stats.lowStock.map(med => ({
        medicine: med.name,
        batch: med.batchNo || "",
        detail: `${med.quantity} left. Reorder level is ${med.reorderLevel || 5}`,
        status: "Low Stock"
      }))
    ].slice(0, 25);

    const body = `
      <div class="summary-grid">
        ${summaryCard("Total Medicines", stats.medicinesCount)}
        ${summaryCard("Low Stock", stats.lowStock.length)}
        ${summaryCard("Expiring Soon", stats.expiring.length)}
        ${summaryCard("Expired", stats.expired.length)}
        ${summaryCard("Today's Sales", formatMoney(stats.todaySalesTotal))}
        ${summaryCard("Today's Profit", formatMoney(stats.todayProfitTotal))}
        ${summaryCard("Stock Value", formatMoney(stats.stockValue))}
        ${summaryCard("Report Date", stats.today)}
      </div>

      <section class="section">
        <h3>Recent Sales</h3>
        ${makeTable(
          ["Receipt", "Customer", "Payment", "Total", "Profit", "Date"],
          stats.recentSales.map(sale => `
            <tr>
              <td>${escapeHtml(sale.receiptNo)}</td>
              <td>${escapeHtml(sale.customerName || "Walk-in")}</td>
              <td>${escapeHtml(sale.paymentMethod || "")}</td>
              <td class="text-right">${formatMoney(sale.total)}</td>
              <td class="text-right">${formatMoney(sale.profit)}</td>
              <td>${safeDateTime(sale.createdAt)}</td>
            </tr>
          `),
          "No sales have been recorded yet."
        )}
      </section>

      <section class="section">
        <h3>Priority Stock Alerts</h3>
        ${makeTable(
          ["Medicine", "Batch", "Alert", "Status"],
          alerts.map(alert => `
            <tr>
              <td>${escapeHtml(alert.medicine)}</td>
              <td>${escapeHtml(alert.batch)}</td>
              <td>${escapeHtml(alert.detail)}</td>
              <td><span class="status">${escapeHtml(alert.status)}</span></td>
            </tr>
          `),
          "No priority stock alerts."
        )}
      </section>
    `;

    return reportShell("Dashboard Report", "Business overview, sales summary, stock value, and alerts.", body);
  } catch (error) {
    console.error("Error building dashboard report:", error);
    return `<h2>Report Generation Failed</h2><p>There was an error loading the data. Please try again.</p>`;
  }
}

async function buildInventoryReport() {
  const medicines = await getAll(STORE.medicines);
  const batches = (await getAll(STORE.batches)).filter(b => b && !b._deleted);
  const suppliers = await getAll(STORE.suppliers);

  const search = $("medicineSearch")?.value.toLowerCase().trim() || "";
  const filter = $("medicineStatusFilter")?.value || "all";

  let filtered = medicines.filter(med => {
    const medBatches = batches.filter(b => String(b.medicineId) === String(med.id));
    const batchText = medBatches.map(b => `${b.batchNo || ""} ${b.expiryDate || ""}`).join(" ");
    const supplier = supplierName(suppliers, med.supplierId).toLowerCase();
    const haystack = `${med.name} ${med.genericName} ${med.batchNo} ${batchText} ${med.category} ${supplier}`.toLowerCase();
    return haystack.includes(search);
  });

  filtered = filtered.filter(med => {
    const medBatches = batches.filter(b => String(b.medicineId) === String(med.id));
    const dates = medBatches.length ? medBatches.map(b => daysUntil(b.expiryDate)) : [daysUntil(med.expiryDate)];
    const minDays = Math.min(...dates);
    const isLow = Number(med.quantity) <= Number(med.reorderLevel || 5);

    if (filter === "low") return isLow;
    if (filter === "expiring") return minDays >= 0 && minDays <= 90;
    if (filter === "expired") return minDays < 0;

    return true;
  });

  filtered.sort((a, b) => a.name.localeCompare(b.name));

  const totalQty = filtered.reduce((sum, med) => sum + Number(med.quantity || 0), 0);
  const stockValue = filtered.reduce((sum, med) => sum + (Number(med.quantity || 0) * Number(med.buyingPrice || 0)), 0);
  const retailValue = filtered.reduce((sum, med) => sum + (Number(med.quantity || 0) * Number(med.sellingPrice || 0)), 0);
  const lowStockCount = filtered.filter(med => Number(med.quantity) <= Number(med.reorderLevel || 5)).length;

  const body = `
    <div class="summary-grid">
      ${summaryCard("Filtered Medicines", filtered.length)}
      ${summaryCard("Total Quantity", totalQty)}
      ${summaryCard("Low Stock Items", lowStockCount)}
      ${summaryCard("Stock Cost Value", formatMoney(stockValue))}
      ${summaryCard("Retail Stock Value", formatMoney(retailValue))}
      ${summaryCard("Search Applied", search || "None")}
      ${summaryCard("Filter Applied", filter)}
      ${summaryCard("Generated", todayISO())}
    </div>

    <section class="section">
      <h3>Medicine Inventory Listing</h3>
      ${makeTable(
        ["Medicine", "Generic", "Batch", "Category", "Supplier", "Qty", "Buy", "Sell", "Wholesale", "Expiry", "Status"],
        filtered.map(med => {
          const status = medicineStatus(med);

          return `
            <tr>
              <td>${escapeHtml(med.name)}</td>
              <td>${escapeHtml(med.genericName || "")}</td>
              <td>${escapeHtml(med.batchNo || "")}</td>
              <td>${escapeHtml(med.category || "")}</td>
              <td>${escapeHtml(supplierName(suppliers, med.supplierId))}</td>
              <td class="text-right">${Number(med.quantity || 0)}</td>
              <td class="text-right">${formatMoney(med.buyingPrice)}</td>
              <td class="text-right">${formatMoney(med.sellingPrice)}</td>
              <td class="text-right">${formatMoney(med.wholesalePrice)}</td>
              <td>${escapeHtml(med.expiryDate || "")}</td>
              <td><span class="status ${status.className}">${escapeHtml(status.label)}</span></td>
            </tr>
          `;
        }),
        "No medicines match the selected filters."
      )}
    </section>
  `;

  return reportShell("Inventory Report", "Professional stock listing with quantities, pricing, expiry, and status.", body);
}

async function buildSalesReport() {
  const subtotal = cart.reduce((sum, item) => sum + (item.qty * item.sellingPrice), 0);
  const discount = cart.reduce((sum, item) => sum + Number(item.discount || 0), 0);
  const total = Math.max(0, subtotal - discount);

  const customer = $("saleCustomer")?.value.trim() || "Walk-in customer";
  const paymentMethod = $("salePaymentMethod")?.value || "Cash";
  const saleType = $("saleType")?.value || "retail";

  const body = `
    <div class="info-grid">
      ${infoBox("Customer / Patient", customer)}
      ${infoBox("Payment Method", paymentMethod)}
      ${infoBox("Sale Type", saleType.toUpperCase())}
    </div>

    <section class="section">
      <h3>Current Sale Items</h3>
      ${makeTable(
        ["Medicine", "Batch", "Qty", "Unit Price", "Discount", "Line Total"],
        cart.map(item => {
          const lineTotal = Math.max(0, (Number(item.qty) * Number(item.sellingPrice)) - Number(item.discount || 0));

          return `
            <tr>
              <td>${escapeHtml(item.name)}</td>
              <td>${escapeHtml(item.batchNo || "")}</td>
              <td class="text-right">${Number(item.qty || 0)}</td>
              <td class="text-right">${formatMoney(item.sellingPrice)}</td>
              <td class="text-right">${formatMoney(item.discount)}</td>
              <td class="text-right">${formatMoney(lineTotal)}</td>
            </tr>
          `;
        }),
        "The cart is currently empty."
      )}

      <div class="totals-box">
        <div class="total-line"><span>Subtotal</span><strong>${formatMoney(subtotal)}</strong></div>
        <div class="total-line"><span>Total Discount</span><strong>${formatMoney(discount)}</strong></div>
        <div class="total-line"><span>Total Due</span><strong>${formatMoney(total)}</strong></div>
      </div>
    </section>
  `;

  return reportShell("Sales POS Report", "Current sale draft prepared for review, printing, or PDF saving.", body);
}

async function buildPurchasesReport() {
  const suppliers = await getAll(STORE.suppliers);
  const purchases = (await getAll(STORE.purchases)).filter(p => p && !p._deleted);

  const supplierId = Number($("purchaseSupplierSelect")?.value || 0);
  const supplier = suppliers.find(item => Number(item.id) === supplierId);
  const invoiceNo = $("purchaseInvoice")?.value.trim() || "Not entered";
  const currentTotal = purchaseLines.reduce((sum, item) => sum + (Number(item.qty || 0) * Number(item.unitCost || 0)), 0);

  const recentPurchases = [...purchases]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 15);

  const body = `
    <div class="info-grid">
      ${infoBox("Supplier", supplier ? supplier.name : "Not selected")}
      ${infoBox("Invoice Number", invoiceNo)}
      ${infoBox("Current Draft Total", formatMoney(currentTotal))}
    </div>

    <section class="section">
      <h3>Current Purchase Lines</h3>
      ${makeTable(
        ["Medicine", "Batch", "Qty", "Unit Cost", "Line Total"],
        purchaseLines.map(item => `
          <tr>
            <td>${escapeHtml(item.name)}</td>
            <td>${escapeHtml(item.batchNo || "")}</td>
            <td class="text-right">${Number(item.qty || 0)}</td>
            <td class="text-right">${formatMoney(item.unitCost)}</td>
            <td class="text-right">${formatMoney(Number(item.qty || 0) * Number(item.unitCost || 0))}</td>
          </tr>
        `),
        "No purchase lines have been added."
      )}

      <div class="totals-box">
        <div class="total-line"><span>Total Cost</span><strong>${formatMoney(currentTotal)}</strong></div>
      </div>
    </section>

    <section class="section">
      <h3>Recent Saved Purchases</h3>
      ${makeTable(
        ["Invoice", "Supplier", "Total Cost", "Created By", "Date"],
        recentPurchases.map(purchase => {
          const purchaseSupplier = suppliers.find(s => Number(s.id) === Number(purchase.supplierId));

          return `
            <tr>
              <td>${escapeHtml(purchase.invoiceNo || "")}</td>
              <td>${escapeHtml(purchaseSupplier ? purchaseSupplier.name : "Unknown")}</td>
              <td class="text-right">${formatMoney(purchase.total)}</td>
              <td>${escapeHtml(purchase.createdByName || "")}</td>
              <td>${safeDateTime(purchase.createdAt)}</td>
            </tr>
          `;
        }),
        "No saved purchases yet."
      )}
    </section>
  `;

  return reportShell("Purchases Report", "Stock-in draft and recent supplier purchase history.", body);
}

async function buildSuppliersReport() {
  const suppliers = await getAll(STORE.suppliers);

  const body = `
    <div class="summary-grid">
      ${summaryCard("Total Suppliers", suppliers.length)}
      ${summaryCard("Report Date", todayISO())}
      ${summaryCard("Generated By", currentUser?.name || "Unknown")}
      ${summaryCard("Data Source", "Local Device")}
    </div>

    <section class="section">
      <h3>Supplier Directory</h3>
      ${makeTable(
        ["Supplier Name", "Phone", "Email", "Address"],
        suppliers.map(supplier => `
          <tr>
            <td>${escapeHtml(supplier.name)}</td>
            <td>${escapeHtml(supplier.phone || "")}</td>
            <td>${escapeHtml(supplier.email || "")}</td>
            <td>${escapeHtml(supplier.address || "")}</td>
          </tr>
        `),
        "No suppliers have been added."
      )}
    </section>
  `;

  return reportShell("Suppliers Report", "Professional supplier contact directory.", body);
}

async function buildReportsPageReport() {
  const reportDate = $("reportDate")?.value || todayISO();

  const medicines = await getAll(STORE.medicines);
  const sales = (await getAll(STORE.sales)).filter(s => s && !s._deleted);

  const selectedSales = sales.filter(sale => isSameDay(sale.createdAt, reportDate));
  const salesTotal = selectedSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const profitTotal = selectedSales.reduce((sum, sale) => sum + Number(sale.profit || 0), 0);

  const lowStock = medicines.filter(med => Number(med.quantity || 0) <= Number(med.reorderLevel || 5));
  const expired = medicines.filter(med => med.expiryDate && daysUntil(med.expiryDate) < 0);
  const expiring = medicines.filter(med => med.expiryDate && daysUntil(med.expiryDate) >= 0 && daysUntil(med.expiryDate) <= 90);

  const alerts = [...expired, ...expiring, ...lowStock]
    .filter((item, index, self) => index === self.findIndex(x => Number(x.id) === Number(item.id)));

  const body = `
    <div class="summary-grid">
      ${summaryCard("Selected Date", reportDate)}
      ${summaryCard("Sales Total", formatMoney(salesTotal))}
      ${summaryCard("Profit Total", formatMoney(profitTotal))}
      ${summaryCard("Transactions", selectedSales.length)}
      ${summaryCard("Low Stock Items", lowStock.length)}
      ${summaryCard("Expired Items", expired.length)}
      ${summaryCard("Expiring Soon", expiring.length)}
      ${summaryCard("Total Alerts", alerts.length)}
    </div>

    <section class="section">
      <h3>Sales for Selected Day</h3>
      ${makeTable(
        ["Receipt", "Customer", "Payment", "Sale Type", "Total", "Profit", "Time"],
        selectedSales.map(sale => `
          <tr>
            <td>${escapeHtml(sale.receiptNo || "N/A")}</td>
            <td>${escapeHtml(sale.customerName || "Walk-in")}</td>
            <td>${escapeHtml(sale.paymentMethod || "")}</td>
            <td>${escapeHtml(sale.saleType || "retail")}</td>
            <td class="text-right">${formatMoney(sale.total)}</td>
            <td class="text-right">${formatMoney(sale.profit)}</td>
            <td>${safeTime(sale.createdAt)}</td>
          </tr>
        `),
        "No sales for the selected date."
      )}
    </section>

    <section class="section">
      <h3>Low Stock / Expiry Alerts</h3>
      <div class="report-table-scroll">
        ${makeTable(
          ["Medicine", "Batch", "Qty", "Reorder Level", "Expiry", "Status"],
          alerts.map(med => {
            const status = medicineStatus(med) || { label: "OK", className: "status-success" };
            return `
              <tr>
                <td>${escapeHtml(med.name || "Unnamed")}</td>
                <td>${escapeHtml(med.batchNo || "N/A")}</td>
                <td class="text-right">${Number(med.quantity || 0)}</td>
                <td class="text-right">${Number(med.reorderLevel || 5)}</td>
                <td>${escapeHtml(formatDateDisplay(med.expiryDate) || "N/A")}</td>
                <td><span class="status ${status.className}">${escapeHtml(status.label)}</span></td>
              </tr>
            `;
          }),
          "No low stock or expiry alerts."
        )}
      </div>
    </section>
  `;

  return reportShell("Daily Reports", "Sales, profit, low stock, expiry, and performance report.", body);
}

async function buildUsersReport() {
  if (!requireRole(["Administrator", "Director"])) {
    return reportShell(
      "Users Report",
      "Access restricted.",
      `<div class="empty-box">Only Admin users can print the Users & Roles report.</div>`
    );
  }

  const users = await getAll(STORE.users);

  const activeUsers = users.filter(user => user.isActive).length;
  const inactiveUsers = users.length - activeUsers;

  const body = `
    <div class="summary-grid">
      ${summaryCard("Total Users", users.length)}
      ${summaryCard("Active Users", activeUsers)}
      ${summaryCard("Inactive Users", inactiveUsers)}
      ${summaryCard("Generated", todayISO())}
    </div>

    <section class="section">
      <h3>Users & Roles</h3>
      ${makeTable(
        ["Name", "Email", "Role", "Status", "Created"],
        users.map(user => `
          <tr>
            <td>${escapeHtml(user.name)}</td>
            <td>${escapeHtml(user.email)}</td>
            <td>${escapeHtml(user.role)}</td>
            <td>${user.isActive ? "Active" : "Inactive"}</td>
            <td>${safeDateTime(user.createdAt)}</td>
          </tr>
        `),
        "No users found."
      )}
    </section>
  `;

  return reportShell("Users & Roles Report", "User access list without passwords or sensitive authentication data.", body);
}

async function buildBackupReport() {
  const users = await getAll(STORE.users);
  const suppliers = await getAll(STORE.suppliers);
  const medicines = await getAll(STORE.medicines);
  const batches = await getAll(STORE.batches);
  const sales = await getAll(STORE.sales);
  const purchases = await getAll(STORE.purchases);
  const auditLogs = await getAll(STORE.auditLogs);

  const body = `
    <div class="summary-grid">
      ${summaryCard("Users", users.length)}
      ${summaryCard("Suppliers", suppliers.length)}
      ${summaryCard("Medicines", medicines.length)}
      ${summaryCard("Batches", batches.length)}
      ${summaryCard("Sales", sales.length)}
      ${summaryCard("Purchases", purchases.length)}
      ${summaryCard("Audit Logs", auditLogs.length)}
      ${summaryCard("Generated", todayISO())}
    </div>

    <section class="section">
      <h3>Backup Summary</h3>
      <div class="empty-box">
        This page prints a backup summary only. Use the <strong>Export Full Backup</strong> button inside the app to download the full JSON backup file.
      </div>
    </section>
  `;

  return reportShell("Backup & Restore Report", "Local data counts and backup readiness summary.", body);
}

async function buildProfessionalPageReport(pageId) {
  if (pageId === "dashboard") return buildDashboardReport();
  if (pageId === "inventory") return buildInventoryReport();
  if (pageId === "sales") return buildSalesReport();
  if (pageId === "purchases") return buildPurchasesReport();
  if (pageId === "suppliers") return buildSuppliersReport();
  if (pageId === "reports") return buildReportsPageReport();
  if (pageId === "users") return buildUsersReport();
  if (pageId === "backup") return buildBackupReport();

  return reportShell(
    "My Rx Report",
    "Professional printable report.",
    `<div class="empty-box">No printable report is configured for this page.</div>`
  );
}

async function printOrExportPagePdf() {
  try {
    const activePage = document.querySelector(".page.active");

    if (!activePage) {
      showToast("No page to print.");
      return;
    }

    const pageId = activePage.id || "page";
    const html = await buildProfessionalPageReport(pageId);

    printHtmlDocument(html);
    showToast("Professional report prepared for printing.");
  } catch (error) {
    console.error("Professional page print failed:", error);
    showToast("Could not prepare professional report.");
  }
}

async function exportBackup() {
  try {
    await dbReady;

    const backup = {
      appName: "Jericho First Aid Drug Shop",
      backupType: "full-local-backup",
      exportedAt: new Date().toISOString(),
      exportedBy: currentUser
        ? {
            id: currentUser.id,
            name: currentUser.name,
            email: currentUser.email,
            role: currentUser.role
          }
        : null,

      users: await getAll(STORE.users),
      suppliers: await getAll(STORE.suppliers),
      medicines: await getAll(STORE.medicines),
      batches: await getAll(STORE.batches),
      sales: await getAll(STORE.sales),
      purchases: await getAll(STORE.purchases),
      expenses: await getAll(STORE.expenses),
      auditLogs: await getAll(STORE.auditLogs)
    };

    const filename = `jericho-backup-${todayISO()}.json`;
    const content = JSON.stringify(backup, null, 2);

    downloadFile(filename, content, "application/json");

    await writeAudit("backup_exported", {
      filename,
      exportedAt: backup.exportedAt
    });

    showToast("Backup exported.");
  } catch (error) {
    console.error("Backup export failed:", error);
    alert("Backup export failed:\n\n" + (error.message || error));
  }
}

async function importBackup(file) {
  if (!file) return;

  const confirmed = confirm(
    "Importing this backup will replace the current data on this device. Continue?"
  );

  if (!confirmed) {
    $("importBackupInput").value = "";
    return;
  }

  try {
    const text = await file.text();

    if (!text.trim()) {
      throw new Error("Backup file is empty.");
    }

    const backup = JSON.parse(text);

    for (const storeName of DB_STORES) {
      if (Array.isArray(backup[storeName])) {
        await clearStore(storeName);
        for (const item of backup[storeName]) {
          await putRecord(storeName, item);
        }
      }
    }

    currentUser = null;
    localStorage.removeItem(SESSION_KEY);

    showToast("Backup imported successfully. Please sign in again.");

    setTimeout(() => {
      location.reload();
    }, 1200);
  } catch (error) {
    console.error("Backup import failed:", error);
    showToast(error.message || "Backup import failed.");
  } finally {
    $("importBackupInput").value = "";
  }
}

async function refreshAll() {
  await populateSupplierOptions();
  await populateMedicineOptions();
  await renderDashboard();
  await renderInventory();
  await renderSuppliers();
  await renderUsers();
  await renderReports();
  await renderSalesHistory();
  await renderMonthlySales();
  await renderDashboardMedicineSearch();
  renderCart();
  renderPurchaseLines();
  await renderPurchaseHistory();
  await renderPurchaseExpenses();
}

function printElement(elementId, title = "Print") {
  const element = $(elementId);
  if (!element) return showToast("Nothing to print.");

  const isReceipt = elementId === "receiptContent";
  const printWindow = window.open("", "_blank", isReceipt ? "width=420,height=700" : "width=900,height=1100");

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        <link rel="stylesheet" href="./src/styles.css" />
        <style>
          @page {
            size: ${isReceipt ? "80mm auto" : "A4 portrait"};
            margin: 0;
          }

          html,
          body {
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            color: #0f172a !important;
            font-family: ${isReceipt ? "'Courier New', Courier, monospace" : "Arial, sans-serif"} !important;
            font-size: ${isReceipt ? "12px" : "12px"} !important;
            line-height: 1.35 !important;
          }

          body {
            padding: ${isReceipt ? "4mm" : "10mm"} !important;
          }

          .no-print,
          button {
            display: none !important;
          }

          a[href]::after {
            content: "" !important;
          }

          .panel,
          .receipt-content {
            box-shadow: none !important;
            border: none !important;
            width: ${isReceipt ? "100%" : "auto"} !important;
            max-width: ${isReceipt ? "72mm" : "none"} !important;
            margin: ${isReceipt ? "0 auto" : "0"} !important;
            padding: ${isReceipt ? "4px" : "20px"} !important;
          }

          ${isReceipt ? `
            .receipt-content,
            .receipt-content * {
              color: #000000 !important;
              font-weight: 700 !important;
            }
            .receipt-brand-header h2,
            .receipt-title,
            .receipt-total-line.grand,
            .receipt-total-line.grand * {
              font-weight: 900 !important;
            }
            .receipt-content thead th {
              background: #000000 !important;
              color: #ffffff !important;
            }
          ` : ""}

          .table-wrap {
            overflow: visible !important;
          }


          table {
            page-break-inside: auto;
          }

          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
        </style>
      </head>

      <body>
        ${element.outerHTML}

        <script>
          window.onload = function () {
            setTimeout(function () {
              window.print();
              window.close();
            }, 500);
          };
        <\/script>
      </body>
    </html>
  `);

  printWindow.document.close();
}
async function markReceiptAsPrinted() {
  if (!currentReceiptSale || !currentReceiptSale.id) return;

  const sale = await getById(STORE.sales, currentReceiptSale.id);
  if (!sale) return;

  if (!sale.printedAt) {
    sale.printedAt = new Date().toISOString();
    sale.locked = true;
    sale.lockedReason = "Receipt printed";
    sale.updatedAt = new Date().toISOString();

    await putRecord(STORE.sales, sale);

    await writeAudit("receipt_printed_sale_locked", {
      saleId: sale.id,
      receiptNo: sale.receiptNo,
      printedBy: currentUser?.name,
      role: currentUser?.role
    });

    currentReceiptSale = sale;
  }
}

async function savePurchaseExpense(event) {
  event.preventDefault();

  if (!requireRole(["Administrator", "Director"])) {
    showToast("Only Administrator or Director can add expenses.");
    return;
  }

  const expenseDate = normalizeDateInput($("expenseDate").value);
  const category = $("expenseCategory").value;
  const amount = Number($("expenseAmount").value || 0);
  const paymentMethod = $("expensePaymentMethod").value;
  const description = $("expenseDescription").value.trim();

  if (!expenseDate || !category || amount <= 0) {
    showToast("Expense date, category, and amount are required.");
    return;
  }

  await addRecord(STORE.expenses, {
    expenseDate,
    category,
    amount,
    paymentMethod,
    description,
    createdBy: currentUser.id,
    createdByName: currentUser.name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  await writeAudit("expense_created", {
    category,
    amount,
    expenseDate
  });

  $("expenseForm").reset();
  $("expenseDate").value = formatDateDisplay(new Date().toISOString());

  showToast("Expense saved.");
  await refreshAll();

  if (typeof queueAutoSync === "function") {
    queueAutoSync();
  }
}

async function renderPurchaseExpenses() {
  const expenses = await getAll(STORE.expenses);

  const sorted = expenses.sort((a, b) => {
    const dateA = new Date(toIsoDate(a.expenseDate) || a.createdAt || 0);
    const dateB = new Date(toIsoDate(b.expenseDate) || b.createdAt || 0);
    return dateB - dateA;
  });

  const total = sorted.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  $("purchaseExpensesTotal").textContent = formatMoney(total);

  $("purchaseExpensesTable").innerHTML = sorted.length ? sorted.map(expense => `
    <tr>
      <td>${escapeHtml(formatDateDisplay(expense.expenseDate))}</td>
      <td>${escapeHtml(expense.category)}</td>
      <td>${escapeHtml(expense.description || "")}</td>
      <td>${escapeHtml(expense.paymentMethod || "")}</td>
      <td>${formatMoney(expense.amount)}</td>
      <td>
        ${requireRole(["Administrator", "Director"]) ? `
          <button class="table-btn danger" data-action="delete-expense" data-id="${expense.id}">
            Delete
          </button>
        ` : ""}
      </td>
    </tr>
  `).join("") : `<tr><td colspan="6">No expenses recorded yet.</td></tr>`;
}

async function deletePurchaseExpense(id) {
  if (!requireRole(["Administrator", "Director"])) {
    showToast("Only Administrator or Director can delete expenses.");
    return;
  }

  const expense = await getById(STORE.expenses, id);
  if (!expense) return;

  if (!confirm(`Delete expense ${expense.category} - ${formatMoney(expense.amount)}?`)) {
    return;
  }

  await deleteEverywhere(STORE.expenses, id);

  await writeAudit("expense_deleted", {
    id,
    category: expense.category,
    amount: expense.amount
  });

  showToast("Expense deleted.");
  await refreshAll();

  if (typeof queueAutoSync === "function") {
    queueAutoSync();
  }
}

function bindEvents() {
  $("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      await login($("loginEmail").value.trim(), $("loginPassword").value);
    } catch (error) {
      showToast(error.message);
    }
  });

  const mobileMenuHeader = document.querySelector(".logo-sidebar-card");
  const sidebar = document.querySelector(".sidebar");

  if (mobileMenuHeader && sidebar) {
    mobileMenuHeader.addEventListener("click", () => {
      if (window.innerWidth <= 768) {
        sidebar.classList.toggle("mobile-menu-open");
      }
    });
  }

  $("logoutBtn").addEventListener("click", logout);

  document.querySelectorAll(".nav-link").forEach(button => {
    button.addEventListener("click", () => {
      showPage(button.dataset.page);

      const sidebarEl = document.querySelector(".sidebar");
      if (window.innerWidth <= 768 && sidebarEl) {
        sidebarEl.classList.remove("mobile-menu-open");
      }
    });
  });

  document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", () => closeModal(button.dataset.close));
  });

  $("modalEditPurchaseBtn")?.addEventListener("click", event => {
    const purchaseId = event.currentTarget.dataset.purchaseId;
    closeModal("purchaseInvoiceModal");
    if (purchaseId) {
      runAction(event, () => editPurchase(purchaseId), "Could not load purchase for editing.");
    }
  });

  $("saleMedicineSelect")?.addEventListener("input", event => {
    populateSaleBatchOptions(event.target.value);
  });

  $("saleMedicineSelect")?.addEventListener("change", event => {
    populateSaleBatchOptions(event.target.value);
  });

  $("addMedicineBtn")?.addEventListener("click", () => openMedicineForm());
  $("medicineForm")?.addEventListener("submit", saveMedicine);
  $("medicineSearch")?.addEventListener("input", renderInventory);
  $("medicineStatusFilter")?.addEventListener("change", renderInventory);

  $("addSupplierBtn")?.addEventListener("click", () => openSupplierForm());
  $("supplierForm")?.addEventListener("submit", saveSupplier);

  $("cancelEditSaleBtn")?.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    resetSaleEditState();
    cart = [];
    $("saleCustomer").value = "";
    renderCart();
  });

  $("clearCartBtn")?.addEventListener("click", () => { cart = []; renderCart(); });

  function runAction(event, action, errorMessage) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    Promise.resolve()
      .then(action)
      .catch(error => {
        console.error(errorMessage, error);
        showToast(error.message || errorMessage);
      });
  }

  $("addToCartBtn")?.addEventListener("click", event => {
    runAction(event, addToCart, "Could not add medicine to cart.");
  });

  $("completeSaleBtn")?.addEventListener("click", event => {
    runAction(event, completeSale, "Could not complete sale.");
  });

  $("printReceiptBtn")?.addEventListener("click", event => {
    runAction(event, async () => {
      await markReceiptAsPrinted();
      printElement("receiptContent", "Sales Receipt");

      if (isDispenser()) {
        showToast("Receipt printed. This sale is now locked.");
      }
    }, "Could not print receipt.");
  });

  $("addPurchaseLineBtn")?.addEventListener("click", event => {
    runAction(event, addPurchaseLine, "Could not add purchase line.");
  });

  $("completePurchaseBtn")?.addEventListener("click", event => {
    runAction(event, completePurchase, "Could not save purchase.");
  });

  $("clearPurchaseBtn")?.addEventListener("click", event => {
    runAction(event, () => {
      editingPurchaseId = null;
      if ($("completePurchaseBtn")) $("completePurchaseBtn").textContent = "Save Purchase";
      purchaseLines = [];
      renderPurchaseLines();
    }, "Could not clear purchase lines.");
  });

  $("printPageBtn")?.addEventListener("click", printOrExportPagePdf);

  $("expenseForm")?.addEventListener("submit", savePurchaseExpense);

  $("refreshReportsBtn")?.addEventListener("click", renderReports);
  $("reportDate")?.addEventListener("change", renderReports);
  $("exportSalesCsvBtn")?.addEventListener("click", exportSalesCsv);

  const printReportBtn = $("printReportBtn");
  if (printReportBtn) {
    printReportBtn.addEventListener("click", () => {
      printElement("reportPrintable", "Sales Report");
    });
  }

  const exportPurchasesCsvBtn = $("exportPurchasesCsvBtn");
  if (exportPurchasesCsvBtn) {
    exportPurchasesCsvBtn.addEventListener("click", exportPurchasesCsv);
  }

  $("addUserBtn")?.addEventListener("click", () => openUserForm());
  $("userForm")?.addEventListener("submit", saveUser);

  $("exportBackupBtn")?.addEventListener("click", exportBackup);
  $("importBackupInput")?.addEventListener("change", event => importBackup(event.target.files[0]));

  document.querySelectorAll(".sync-now-btn").forEach(button => {
    button.addEventListener("click", () => {
      if (typeof syncNow === "function") {
        syncNow();
      } else {
        showToast("Sync file is not loaded.");
      }
    });
  });

  $("installBtn").addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    $("installBtn").classList.add("hidden");
  });

  document.body.addEventListener("click", async event => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    const id = target.dataset.id;
    const index = Number(target.dataset.index);

    if (action === "edit-medicine") {
      event.preventDefault();
      openMedicineForm(id);
    }

    if (action === "delete-medicine") {
      event.preventDefault();
      deleteMedicine(id);
    }

    if (action === "edit-supplier") {
      event.preventDefault();
      openSupplierForm(id);
    }

    if (action === "delete-supplier") {
      event.preventDefault();
      deleteSupplier(id);
    }

    if (action === "view-purchase") {
      runAction(event, () => viewPurchaseInvoice(id), "Could not open invoice.");
    }

    if (action === "edit-purchase") {
      event.preventDefault();
      editPurchase(id);
    }

    if (action === "delete-purchase") {
      event.preventDefault();
      deletePurchase(id);
    }

    if (action === "view-receipt") {
      runAction(event, () => viewSaleReceipt(id), "Could not open receipt.");
    }

    if (action === "edit-sale") {
      runAction(event, () => editSale(id), "Could not edit sale.");
    }

    if (action === "delete-sale") {
      runAction(event, () => deleteSale(id), "Could not delete sale.");
    }

    if (action === "remove-cart") { cart.splice(index, 1); renderCart(); }
    if (action === "remove-purchase-line") { purchaseLines.splice(index, 1); renderPurchaseLines(); }
    if (action === "delete-expense") deletePurchaseExpense(id);
    if (action === "edit-user") openUserForm(id);
    if (action === "delete-user") deleteUser(id);
  });

  const dashMedicineSearch = $("dashMedicineSearch");
  if (dashMedicineSearch) {
    dashMedicineSearch.addEventListener("input", renderDashboardMedicineSearch);
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    $("installBtn").classList.remove("hidden");
  });
}

async function init() {
  await dbReady;
  await seedInitialData();
  bindEvents();

  attachDateMask("purchaseExpiryDate");
  attachDateMask("reportDate");
  attachDateMask("purchaseDate");
  attachDateMask("expenseDate");

  if ($("reportDate")) {
    $("reportDate").value = todayISO();
  }

  if ($("expenseDate")) {
    $("expenseDate").value = formatDateDisplay(new Date().toISOString());
  }

  const saved = localStorage.getItem(SESSION_KEY);

  if (saved) {
    try {
      currentUser = JSON.parse(saved);

      if (currentUser && currentUser.id && currentUser.role) {
        showApp();
      } else {
        logout();
      }
    } catch {
      logout();
    }
  } else {
    logout();
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

init().catch(error => {
  console.error("Startup error:", error);

  const realMessage = error && error.message
    ? error.message
    : String(error);

  const toast = document.getElementById("toast");

  if (typeof showToast === "function" && toast) {
    showToast(realMessage);
  } else {
    alert(realMessage);
  }
});
