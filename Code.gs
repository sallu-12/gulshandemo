/**
 * ============================================================================
 * FABRICATION & WELDING SHOP — BACKEND API & ROUTER (Code.gs)
 * ============================================================================
 */

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Web App entry point.
 * Routes to Customer Showroom (default) or Owner Admin Dashboard (?page=admin).
 */
function doGet(e) {
  if (!isAppLicenseActive_()) {
    return HtmlService.createHtmlOutput(buildSuspendedHtml_())
      .setTitle('Service Suspended')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  const params = (e && e.parameter) ? e.parameter : {};
  const page = String(params.page || 'customer').toLowerCase();

  if (page === 'admin') {
    if (!isAuthorizedAdmin_()) {
      return HtmlService.createHtmlOutput(buildUnauthorizedHtml_())
        .setTitle('Access Denied | Admin Dashboard')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }
    const adminTemplate = HtmlService.createTemplateFromFile('Admin');
    adminTemplate.initialTab = params.tab || 'dashboard';
    return adminTemplate.evaluate()
      .setTitle('Owner Admin Dashboard | Fabrication Shop')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  const template = HtmlService.createTemplateFromFile('Index');
  template.initialView = params.view || 'home';
  template.initialCategory = params.category || 'All';
  template.initialDesign = params.design || '';
  return template.evaluate()
    .setTitle('Steel & Fabrication Showroom | Custom Almari, Cooler, Gate & Grill')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Helper to include HTML/CSS/JS partials in templates.
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ============================================================================
// DATABASE & SETTINGS HELPERS
// ============================================================================

function getSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('SPREADSHEET_ID');
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (e) {
      // Fall through to active spreadsheet
    }
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('Database not initialized. Run initializeDatabase() in Setup.gs first.');
  }
  props.setProperty('SPREADSHEET_ID', active.getId());
  return active;
}

function getSheetObjects_(sheetName) {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];

  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const rows = [];

  for (let r = 1; r < data.length; r++) {
    const obj = { _rowIndex: r + 1 };
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      const val = data[r][c];
      if (val !== '' && val !== null && val !== undefined) hasValue = true;
      obj[headers[c]] = (val instanceof Date) ? val.toISOString() : val;
    }
    if (hasValue) rows.push(obj);
  }
  return rows;
}

function getSettingsMap_() {
  const rows = getSheetObjects_('ShopSettings');
  const map = {};
  rows.forEach(function(r) {
    if (r.Key) map[String(r.Key)] = String(r.Value || '');
  });
  return map;
}

// ============================================================================
// SECURITY & AUTHENTICATION
// ============================================================================

/**
 * Verifies the active Google user against AdminEmail (or spreadsheet owner).
 * Note: On a public "Anyone" + "Execute as: Me" deployment, consumer Gmail
 * accounts return "" for getActiveUser().getEmail(), which safely denies access.
 * The Owner Admin deployment should be deployed with "Who has access: Only myself"
 * and "Execute as: User accessing the web app".
 */
function isAuthorizedAdmin_() {
  const activeEmail = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!activeEmail) return false;

  const settings = getSettingsMap_();
  const configuredAdmin = String(settings.AdminEmail || '').trim().toLowerCase();
  const effectiveEmail = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();

  let ownerEmail = '';
  try {
    const ssFile = DriveApp.getFileById(getSpreadsheet_().getId());
    ownerEmail = String(ssFile.getOwner().getEmail() || '').trim().toLowerCase();
  } catch (e) {
    ownerEmail = '';
  }

  return (
    (configuredAdmin && activeEmail === configuredAdmin) ||
    (ownerEmail && activeEmail === ownerEmail) ||
    (effectiveEmail && activeEmail === effectiveEmail)
  );
}

function requireAdmin_() {
  if (!isAuthorizedAdmin_()) {
    throw new Error('UNAUTHORIZED: Admin access required. Please sign in with the authorized owner Google account.');
  }
}

function buildUnauthorizedHtml_() {
  return '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{font-family:system-ui,sans-serif;background:#0B132B;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;}' +
    '.card{background:#1C2541;border:1px solid #334155;border-radius:16px;padding:32px;max-width:440px;text-align:center;}' +
    'h1{color:#F97316;margin:0 0 12px;font-size:22px;}p{color:#CBD5E1;line-height:1.6;font-size:14px;}</style></head>' +
    '<body><div class="card"><h1>Unauthorized Access</h1>' +
    '<p>This Admin Dashboard is restricted to the shop owner.</p>' +
    '<p>If you are the owner, please open your dedicated <strong>Admin Web App URL</strong> (deployed with <em>Execute as: User accessing the web app</em> and <em>Who has access: Only myself</em>) while signed in to your authorized Google account.</p>' +
    '</div></body></html>';
}

// ============================================================================
// PUBLIC CUSTOMER ENDPOINTS
// ============================================================================

/**
 * Returns ONLY public showroom data (shop info, active categories, products).
 * Never exposes AdminEmail, customer records, quotations, or orders.
 */
function getPublicShopData() {
  if (!isAppLicenseActive_()) {
    throw new Error('SERVICE_SUSPENDED: Application license is currently paused.');
  }
  const settings = getSettingsMap_();
  let webAppUrl = settings.CustomerWebAppUrl || '';
  if (!webAppUrl) {
    try {
      webAppUrl = ScriptApp.getService().getUrl() || '';
    } catch (e) {
      webAppUrl = '';
    }
  }

  const publicSettings = {
    ShopName: settings.ShopName || 'Gulshan Steel Furniture',
    ShopNameHI: settings.ShopNameHI || 'गुलशन स्टील फर्नीचर',
    ShopTagline: settings.ShopTagline || 'Rolling Shutter • Desert & Duct Cooler • Almirah & Office Table • Sheds • Grill & Gate',
    ShopAddress: settings.ShopAddress || 'B 52-53, Netaji Nagar, Pardi Naka, Bhandara Road, Nagpur - 440035',
    ShopPhone: settings.ShopPhone || '+91 93265 53681',
    ShopWhatsApp: settings.ShopWhatsApp || '919326553681',
    ShopEmail: settings.ShopEmail || 'sohel00009@gmail.com',
    ShopLogoURL: settings.ShopLogoURL || '',
    ShopGST: settings.ShopGST || '27BCAPM4537M1ZB',
    ShopMapURL: settings.ShopMapURL || '',
    CustomerWebAppUrl: webAppUrl
  };

  const categories = getSheetObjects_('Categories')
    .filter(function(c) { return String(c.IsActive).toUpperCase() !== 'FALSE'; })
    .sort(function(a, b) { return Number(a.SortOrder || 0) - Number(b.SortOrder || 0); });

  const products = getSheetObjects_('Products').map(function(p) {
    return {
      ProductID: String(p.ProductID || ''),
      Category: String(p.Category || ''),
      ProductName: String(p.ProductName || ''),
      Description: String(p.Description || ''),
      ImageURL: String(p.ImageURL || ''),
      Material: String(p.Material || ''),
      Colour: String(p.Colour || ''),
      Availability: String(p.Availability || '')
    };
  });

  return {
    settings: publicSettings,
    categories: categories,
    products: products
  };
}

/**
 * Privacy-safe customer order/quotation status tracker.
 * Requires QuotationID + last 4 digits of mobile number.
 */
function trackCustomerStatus(quotationId, phoneLast4) {
  if (!isAppLicenseActive_()) {
    throw new Error('SERVICE_SUSPENDED');
  }
  const qId = sanitizeText_(quotationId, 30).toUpperCase();
  const last4 = String(phoneLast4 || '').replace(/\D/g, '');
  if (!qId || last4.length !== 4) {
    throw new Error('Please enter a valid Quotation ID (e.g. QT-1001) and last 4 digits of your mobile number.');
  }

  const quotes = getSheetObjects_('Quotations');
  const q = quotes.find(function(item) {
    const pDigits = String(item.Phone || '').replace(/\D/g, '');
    return String(item.QuotationID || '').toUpperCase() === qId && pDigits.slice(-4) === last4;
  });

  if (!q) {
    throw new Error('No matching quotation found. Please check your Quotation ID and mobile digits.');
  }

  const orders = getSheetObjects_('Orders');
  const ord = orders.find(function(o) { return String(o.QuotationID || '').toUpperCase() === qId; });

  return {
    QuotationID: q.QuotationID,
    Category: q.Category,
    ProductID: q.ProductID,
    Size: q.Width + ' x ' + q.Height + ' ' + q.Unit,
    Quantity: q.Quantity,
    Status: q.Status,
    EstimatedCompletionDate: q.EstimatedCompletionDate || 'To be confirmed',
    OrderID: ord ? ord.OrderID : '',
    OrderStatus: ord ? ord.OrderStatus : '',
    PaymentStatus: ord ? ord.PaymentStatus : '',
    CreatedAt: q.CreatedAt
  };
}

/**
 * Validates and saves a customer quotation request + optional private photo.
 */
function submitQuotation(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid submission data.');
  }

  const customerName = sanitizeText_(payload.customerName, 100);
  const phone = String(payload.phone || '').replace(/[^\d+]/g, '').trim();
  const category = sanitizeText_(payload.category, 50);
  const productId = sanitizeText_(payload.productId || 'CUSTOM', 40);
  const width = Number(payload.width);
  const height = Number(payload.height);
  const depth = payload.depth !== '' && payload.depth !== null && payload.depth !== undefined ? Number(payload.depth) : '';
  const unit = (payload.unit === 'Inches' || payload.unit === 'Feet') ? payload.unit : 'Feet';
  const material = sanitizeText_(payload.material || 'Standard MS / Steel', 100);
  const colour = sanitizeText_(payload.colour || 'Standard', 80);
  const quantity = parseInt(payload.quantity, 10);
  const siteVisitTag = payload.siteVisit ? '[Site Visit Requested] ' : '';
  const requirements = sanitizeText_(siteVisitTag + (payload.requirements || ''), 1000);
  const location = sanitizeText_(payload.location, 200);

  if (!customerName || customerName.length < 2) {
    throw new Error('Please enter a valid customer name.');
  }
  const digitsOnly = phone.replace(/\D/g, '');
  if (digitsOnly.length < 10 || digitsOnly.length > 15) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }
  if (!category) {
    throw new Error('Please select a product category.');
  }
  if (!isFinite(width) || width <= 0 || !isFinite(height) || height <= 0) {
    throw new Error('Please enter valid positive width and height measurements.');
  }
  if (depth !== '' && (!isFinite(depth) || depth < 0)) {
    throw new Error('Depth measurement must be a valid positive number.');
  }
  if (!isFinite(quantity) || quantity < 1 || quantity > 500) {
    throw new Error('Quantity must be between 1 and 500.');
  }
  if (!location || location.length < 3) {
    throw new Error('Please enter your delivery location.');
  }

  // Handle optional private photo upload
  let photoRef = '';
  if (payload.photoBase64 && payload.photoMimeType) {
    const fileInfo = saveUploadedImage_(
      payload.photoBase64,
      payload.photoMimeType,
      payload.photoName || 'customer-ref.jpg',
      false // Private folder
    );
    photoRef = fileInfo.fileId;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getSpreadsheet_();
    const qSheet = ss.getSheetByName('Quotations');
    const quotationId = generateNextId_(qSheet, 'QT-', 1001);
    const now = new Date().toISOString();

    qSheet.appendRow([
      quotationId,
      customerName,
      phone,
      productId,
      category,
      width,
      height,
      depth,
      unit,
      material,
      colour,
      quantity,
      photoRef,
      requirements,
      location,
      '', // EstimatedPrice
      '', // FinalPrice
      'Pending', // Status
      now, // CreatedAt
      '', // DeliveryCharges
      '', // EstimatedCompletionDate
      '', // AdminNotes
      now // UpdatedAt
    ]);

    upsertCustomerRecord_(ss, customerName, phone, location, now, 1, 0);

    return {
      success: true,
      quotationId: quotationId,
      status: 'Pending',
      createdAt: now
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// ADMIN ENDPOINTS (ALL PROTECTED BY requireAdmin_())
// ============================================================================

function adminGetDashboardData() {
  requireAdmin_();

  const settings = getSettingsMap_();
  const categories = getSheetObjects_('Categories');
  const products = getSheetObjects_('Products');
  const quotations = getSheetObjects_('Quotations').reverse();
  const orders = getSheetObjects_('Orders').reverse();
  const payments = getSheetObjects_('Payments').reverse();

  // Attach product image lookup for quotations
  const productMap = {};
  products.forEach(function(p) {
    productMap[p.ProductID] = p;
  });

  const enrichedQuotations = quotations.map(function(q) {
    const prod = productMap[q.ProductID] || null;
    q.DesignImageURL = prod ? prod.ImageURL : '';
    q.DesignName = prod ? prod.ProductName : (q.ProductID === 'CUSTOM' ? 'Custom Design' : q.ProductID);
    return q;
  });

  const pendingStatuses = ['Pending', 'Under Review'];
  const confirmedStatuses = ['Order Confirmed', 'In Production'];

  let pendingCount = 0;
  enrichedQuotations.forEach(function(q) {
    if (pendingStatuses.indexOf(q.Status) !== -1) pendingCount++;
  });

  let confirmedCount = 0;
  let completedCount = 0;
  let totalOutstanding = 0;

  orders.forEach(function(o) {
    if (confirmedStatuses.indexOf(o.OrderStatus) !== -1) confirmedCount++;
    if (o.OrderStatus === 'Completed') completedCount++;
    totalOutstanding += Number(o.RemainingAmount || 0);
  });

  let webAppUrl = settings.CustomerWebAppUrl || '';
  if (!webAppUrl) {
    try {
      webAppUrl = ScriptApp.getService().getUrl() || '';
    } catch (e) {
      webAppUrl = '';
    }
  }

  return {
    stats: {
      totalProducts: products.length,
      totalQuotations: quotations.length,
      pendingQuotations: pendingCount,
      confirmedOrders: confirmedCount,
      totalOutstanding: totalOutstanding,
      completedOrders: completedCount
    },
    settings: settings,
    webAppUrl: webAppUrl,
    adminEmail: Session.getActiveUser().getEmail(),
    categories: categories,
    products: products,
    quotations: enrichedQuotations,
    orders: orders,
    payments: payments
  };
}

/**
 * Allows the authorized admin to preview a private customer reference photo.
 */
function adminGetPrivatePhotoDataUrl(fileId) {
  requireAdmin_();
  if (!fileId) return '';
  try {
    const file = DriveApp.getFileById(String(fileId).trim());
    const blob = file.getBlob();
    const mime = blob.getContentType();
    const b64 = Utilities.base64Encode(blob.getBytes());
    return 'data:' + mime + ';base64,' + b64;
  } catch (e) {
    throw new Error('Unable to load customer photo: ' + e.message);
  }
}

/**
 * Adds or edits a product in the Products sheet.
 */
function adminSaveProduct(payload) {
  requireAdmin_();
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid product payload.');
  }

  const productName = sanitizeText_(payload.ProductName, 120);
  const category = sanitizeText_(payload.Category, 50);
  const description = sanitizeText_(payload.Description, 1000);
  const material = sanitizeText_(payload.Material, 150);
  const colour = sanitizeText_(payload.Colour, 150);
  const availability = sanitizeText_(payload.Availability || 'Custom Size Available', 80);

  if (!productName || !category || !material) {
    throw new Error('Product Name, Category, and Material are required.');
  }

  let imageUrl = sanitizeText_(payload.ImageURL || '', 50000);
  if (payload.imageBase64 && payload.imageMimeType) {
    const uploaded = saveUploadedImage_(
      payload.imageBase64,
      payload.imageMimeType,
      payload.imageName || (productName + '.jpg'),
      true // Public folder
    );
    imageUrl = uploaded.publicUrl;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getSpreadsheet_();
    const sheet = ss.getSheetByName('Products');
    const now = new Date().toISOString();

    if (payload.isEdit && payload.ProductID) {
      const rowIdx = findRowIndexByColumn_(sheet, 1, payload.ProductID);
      if (rowIdx === -1) throw new Error('Product not found: ' + payload.ProductID);

      const existingImage = sheet.getRange(rowIdx, 5).getValue();
      const finalImage = imageUrl || existingImage;
      const createdAt = sheet.getRange(rowIdx, 9).getValue() || now;

      sheet.getRange(rowIdx, 1, 1, 9).setValues([[
        payload.ProductID, category, productName, description,
        finalImage, material, colour, availability, createdAt
      ]]);

      return { success: true, productId: payload.ProductID, updated: true };
    } else {
      let productId = sanitizeText_(payload.ProductID || '', 30).toUpperCase();
      if (!productId) {
        productId = generateCategoryProductId_(sheet, category);
      } else if (findRowIndexByColumn_(sheet, 1, productId) !== -1) {
        throw new Error('Product ID "' + productId + '" already exists.');
      }

      if (!imageUrl) {
        imageUrl = buildSampleSvgDataUri_(productId, productName, category);
      }

      sheet.appendRow([
        productId, category, productName, description,
        imageUrl, material, colour, availability, now
      ]);

      return { success: true, productId: productId, updated: false };
    }
  } finally {
    lock.releaseLock();
  }
}

function adminDeleteProduct(productId) {
  requireAdmin_();
  if (!productId) throw new Error('Product ID is required.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getSpreadsheet_().getSheetByName('Products');
    const rowIdx = findRowIndexByColumn_(sheet, 1, productId);
    if (rowIdx === -1) throw new Error('Product not found.');
    sheet.deleteRow(rowIdx);
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Updates quotation pricing/status and auto-creates/syncs Order when confirmed.
 */
function adminUpdateQuotation(payload) {
  requireAdmin_();
  if (!payload || !payload.QuotationID) {
    throw new Error('QuotationID is required.');
  }

  const allowedStatuses = [
    'Pending', 'Under Review', 'Quoted', 'Accepted',
    'Rejected', 'Order Confirmed', 'In Production', 'Completed'
  ];
  if (allowedStatuses.indexOf(payload.Status) === -1) {
    throw new Error('Invalid quotation status.');
  }

  const estPrice = payload.EstimatedPrice !== '' && payload.EstimatedPrice !== null ? Number(payload.EstimatedPrice) : '';
  const finalPrice = payload.FinalPrice !== '' && payload.FinalPrice !== null ? Number(payload.FinalPrice) : '';
  const deliveryCharges = payload.DeliveryCharges !== '' && payload.DeliveryCharges !== null ? Number(payload.DeliveryCharges) : '';
  const completionDate = sanitizeText_(payload.EstimatedCompletionDate || '', 60);
  const adminNotes = sanitizeText_(payload.AdminNotes || '', 1000);

  if ((estPrice !== '' && (!isFinite(estPrice) || estPrice < 0)) ||
      (finalPrice !== '' && (!isFinite(finalPrice) || finalPrice < 0)) ||
      (deliveryCharges !== '' && (!isFinite(deliveryCharges) || deliveryCharges < 0))) {
    throw new Error('Prices and delivery charges must be valid non-negative numbers.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getSpreadsheet_();
    const qSheet = ss.getSheetByName('Quotations');
    const rowIdx = findRowIndexByColumn_(qSheet, 1, payload.QuotationID);
    if (rowIdx === -1) throw new Error('Quotation not found.');

    const now = new Date().toISOString();
    const rowValues = qSheet.getRange(rowIdx, 1, 1, 23).getValues()[0];

    // Columns: 16=EstimatedPrice, 17=FinalPrice, 18=Status, 20=DeliveryCharges, 21=EstimatedCompletionDate, 22=AdminNotes, 23=UpdatedAt
    qSheet.getRange(rowIdx, 16, 1, 3).setValues([[estPrice, finalPrice, payload.Status]]);
    qSheet.getRange(rowIdx, 20, 1, 4).setValues([[deliveryCharges, completionDate, adminNotes, now]]);

    // Auto-create or sync Order if status is Order Confirmed / In Production / Completed
    const orderStatuses = ['Order Confirmed', 'In Production', 'Completed'];
    let createdOrderId = null;

    if (orderStatuses.indexOf(payload.Status) !== -1) {
      const oSheet = ss.getSheetByName('Orders');
      const existingOrderRow = findRowIndexByColumn_(oSheet, 2, payload.QuotationID);
      const totalAmount = Number(finalPrice || estPrice || 0) + Number(deliveryCharges || 0);

      if (existingOrderRow === -1) {
        createdOrderId = generateNextId_(oSheet, 'ORD-', 1001);
        const productSummary = rowValues[4] + ' (' + rowValues[3] + ') - ' + rowValues[5] + 'x' + rowValues[6] + ' ' + rowValues[8];
        oSheet.appendRow([
          createdOrderId,
          payload.QuotationID,
          rowValues[1], // CustomerName
          rowValues[2], // Phone
          totalAmount,
          0, // PaidAmount
          totalAmount, // RemainingAmount
          completionDate || '', // DueDate
          payload.Status, // OrderStatus
          totalAmount === 0 ? 'Paid' : 'Unpaid', // PaymentStatus
          productSummary,
          now
        ]);
      } else {
        const currentPaid = Number(oSheet.getRange(existingOrderRow, 6).getValue() || 0);
        const remaining = Math.max(0, totalAmount - currentPaid);
        const payStatus = remaining <= 0 ? 'Paid' : (currentPaid > 0 ? 'Partially Paid' : 'Unpaid');
        oSheet.getRange(existingOrderRow, 5).setValue(totalAmount);
        oSheet.getRange(existingOrderRow, 7).setValue(remaining);
        oSheet.getRange(existingOrderRow, 9).setValue(payload.Status);
        oSheet.getRange(existingOrderRow, 10).setValue(payStatus);
      }
    }

    return {
      success: true,
      quotationId: payload.QuotationID,
      createdOrderId: createdOrderId
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Records a payment against an order and recalculates balances automatically.
 */
function adminRecordPayment(payload) {
  requireAdmin_();
  if (!payload || !payload.OrderID) {
    throw new Error('OrderID is required.');
  }

  const amount = Number(payload.Amount);
  if (!isFinite(amount) || amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  const paymentMethod = sanitizeText_(payload.PaymentMethod || 'Cash', 50);
  const notes = sanitizeText_(payload.Notes || '', 300);
  const paymentDate = sanitizeText_(payload.PaymentDate || new Date().toISOString().slice(0, 10), 30);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getSpreadsheet_();
    const oSheet = ss.getSheetByName('Orders');
    const pSheet = ss.getSheetByName('Payments');

    const orderRow = findRowIndexByColumn_(oSheet, 1, payload.OrderID);
    if (orderRow === -1) throw new Error('Order not found.');

    const paymentId = generateNextId_(pSheet, 'PAY-', 1001);
    const adminEmail = Session.getActiveUser().getEmail() || 'Owner';

    pSheet.appendRow([
      paymentId,
      payload.OrderID,
      amount,
      paymentDate,
      paymentMethod,
      notes,
      adminEmail
    ]);

    // Recalculate total paid from all payment records for this OrderID
    const allPayments = getSheetObjects_('Payments');
    let totalPaid = 0;
    allPayments.forEach(function(p) {
      if (String(p.OrderID) === String(payload.OrderID)) {
        totalPaid += Number(p.Amount || 0);
      }
    });

    const totalAmount = Number(oSheet.getRange(orderRow, 5).getValue() || 0);
    const remaining = Math.max(0, totalAmount - totalPaid);
    const paymentStatus = remaining <= 0 ? 'Paid' : (totalPaid > 0 ? 'Partially Paid' : 'Unpaid');

    oSheet.getRange(orderRow, 6).setValue(totalPaid);
    oSheet.getRange(orderRow, 7).setValue(remaining);
    if (payload.DueDate) {
      oSheet.getRange(orderRow, 8).setValue(sanitizeText_(payload.DueDate, 30));
    }
    oSheet.getRange(orderRow, 10).setValue(paymentStatus);

    return {
      success: true,
      paymentId: paymentId,
      totalPaid: totalPaid,
      remainingAmount: remaining,
      paymentStatus: paymentStatus
    };
  } finally {
    lock.releaseLock();
  }
}

function adminUpdateOrderStatus(orderId, orderStatus, dueDate) {
  requireAdmin_();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const oSheet = getSpreadsheet_().getSheetByName('Orders');
    const rowIdx = findRowIndexByColumn_(oSheet, 1, orderId);
    if (rowIdx === -1) throw new Error('Order not found.');
    if (orderStatus) oSheet.getRange(rowIdx, 9).setValue(sanitizeText_(orderStatus, 50));
    if (dueDate !== undefined) oSheet.getRange(rowIdx, 8).setValue(sanitizeText_(dueDate, 30));
    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function adminSaveSettings(newSettings) {
  requireAdmin_();
  if (!newSettings || typeof newSettings !== 'object') {
    throw new Error('Invalid settings object.');
  }

  const allowedKeys = [
    'ShopName', 'ShopNameHI', 'ShopTagline', 'ShopAddress',
    'ShopPhone', 'ShopWhatsApp', 'AdminEmail', 'CustomerWebAppUrl'
  ];

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getSpreadsheet_().getSheetByName('ShopSettings');
    const data = sheet.getDataRange().getValues();

    allowedKeys.forEach(function(key) {
      if (newSettings[key] !== undefined) {
        const val = sanitizeText_(String(newSettings[key]), 300);
        let found = false;
        for (let i = 1; i < data.length; i++) {
          if (data[i][0] === key) {
            sheet.getRange(i + 1, 2).setValue(val);
            found = true;
            break;
          }
        }
        if (!found) {
          sheet.appendRow([key, val]);
        }
      }
    });

    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// INTERNAL UTILITIES (IMAGE UPLOAD, ID GENERATION, SANITIZATION)
// ============================================================================

function saveUploadedImage_(base64Data, mimeType, fileName, isPublic) {
  if (ALLOWED_IMAGE_MIMES.indexOf(mimeType) === -1) {
    throw new Error('Invalid image format. Only JPG, PNG, and WEBP images are allowed.');
  }

  const cleanBase64 = String(base64Data).replace(/^data:[^;]+;base64,/, '');
  const bytes = Utilities.base64Decode(cleanBase64);
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error('Image size exceeds the 5 MB limit.');
  }

  const settings = getSettingsMap_();
  const folderId = isPublic ? settings.PublicImagesFolderId : settings.PrivateUploadsFolderId;
  if (!folderId) {
    throw new Error('Drive folder not initialized. Run initializeDatabase() first.');
  }

  const folder = DriveApp.getFolderById(folderId);
  const safeName = sanitizeText_(fileName, 80).replace(/[^a-zA-Z0-9._-]/g, '_') || 'image.jpg';
  const blob = Utilities.newBlob(bytes, mimeType, Date.now() + '_' + safeName);
  const file = folder.createFile(blob);

  if (isPublic) {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } else {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  }

  return {
    fileId: file.getId(),
    publicUrl: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000'
  };
}

function generateNextId_(sheet, prefix, startNumber) {
  const lastRow = sheet.getLastRow();
  let maxNum = startNumber - 1;
  if (lastRow >= 2) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    ids.forEach(function(row) {
      const idStr = String(row[0] || '');
      if (idStr.indexOf(prefix) === 0) {
        const num = parseInt(idStr.replace(prefix, ''), 10);
        if (isFinite(num) && num > maxNum) maxNum = num;
      }
    });
  }
  return prefix + (maxNum + 1);
}

function generateCategoryProductId_(sheet, category) {
  const prefixMap = {
    'Almari': 'ALM-',
    'Cooler': 'COL-',
    'Gate': 'GAT-',
    'Grill': 'GRL-',
    'Rolling Shutter': 'SHT-',
    'Fabrication & Sheds': 'FAB-'
  };
  const prefix = prefixMap[category] || (category.substring(0, 3).toUpperCase() + '-');
  const lastRow = sheet.getLastRow();
  let maxNum = 0;
  if (lastRow >= 2) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    ids.forEach(function(row) {
      const idStr = String(row[0] || '');
      if (idStr.indexOf(prefix) === 0) {
        const num = parseInt(idStr.replace(prefix, ''), 10);
        if (isFinite(num) && num > maxNum) maxNum = num;
      }
    });
  }
  const next = String(maxNum + 1);
  return prefix + ('000' + next).slice(-3);
}

function findRowIndexByColumn_(sheet, colIndex, targetValue) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const vals = sheet.getRange(2, colIndex, lastRow - 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === String(targetValue).trim()) {
      return i + 2;
    }
  }
  return -1;
}

function upsertCustomerRecord_(ss, name, phone, location, now, addQuotes, addOrders) {
  const cSheet = ss.getSheetByName('Customers');
  const rowIdx = findRowIndexByColumn_(cSheet, 3, phone);
  if (rowIdx === -1) {
    const custId = generateNextId_(cSheet, 'CUST-', 1001);
    cSheet.appendRow([custId, name, phone, location, addQuotes, addOrders, now, now]);
  } else {
    const curQuotes = Number(cSheet.getRange(rowIdx, 5).getValue() || 0);
    const curOrders = Number(cSheet.getRange(rowIdx, 6).getValue() || 0);
    cSheet.getRange(rowIdx, 2).setValue(name);
    cSheet.getRange(rowIdx, 4).setValue(location);
    cSheet.getRange(rowIdx, 5).setValue(curQuotes + addQuotes);
    cSheet.getRange(rowIdx, 6).setValue(curOrders + addOrders);
    cSheet.getRange(rowIdx, 8).setValue(now);
  }
}

function sanitizeText_(val, maxLen) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().substring(0, maxLen || 255);
}

// ============================================================================
// REMOTE LICENSE / KILL-SWITCH CONTROL
// ============================================================================

/**
 * Checks ScriptProperties, ShopSettings, and optional remote LicenseControlUrl.
 * Cached for 60 seconds via CacheService for fast page loads.
 */
function isAppLicenseActive_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('APP_LICENSE_STATUS') === 'SUSPENDED') return false;

  const cache = CacheService.getScriptCache();
  const cached = cache.get('LICENSE_CHECK');
  if (cached === 'SUSPENDED') return false;
  if (cached === 'ACTIVE') return true;

  const settings = getSettingsMap_();
  if (String(settings.LicenseStatus || 'ACTIVE').toUpperCase() === 'SUSPENDED') {
    cache.put('LICENSE_CHECK', 'SUSPENDED', 60);
    return false;
  }

  const remoteUrl = String(settings.LicenseControlUrl || '').trim();
  if (remoteUrl) {
    try {
      const resp = UrlFetchApp.fetch(remoteUrl, { muteHttpExceptions: true });
      if (resp.getResponseCode() === 200) {
        const body = resp.getContentText().toUpperCase();
        if (body.indexOf('SUSPENDED') !== -1 || body.indexOf('"ACTIVE":FALSE') !== -1) {
          cache.put('LICENSE_CHECK', 'SUSPENDED', 60);
          return false;
        }
      }
    } catch (e) {
      // Fail-open on transient network error so legitimate shop isn't locked out
    }
  }

  cache.put('LICENSE_CHECK', 'ACTIVE', 60);
  return true;
}

/**
 * Developer helper: run from Apps Script editor to instantly pause or resume app.
 */
function setAppLicenseStatus(status) {
  const clean = String(status || 'ACTIVE').toUpperCase() === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
  PropertiesService.getScriptProperties().setProperty('APP_LICENSE_STATUS', clean);
  CacheService.getScriptCache().remove('LICENSE_CHECK');
  return 'App license status set to: ' + clean;
}

function buildSuspendedHtml_() {
  return '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{font-family:system-ui,sans-serif;background:#0B132B;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;}' +
    '.card{background:#1C2541;border:1px solid #334155;border-radius:16px;padding:32px;max-width:420px;text-align:center;}' +
    'h1{color:#F97316;margin:0 0 12px;font-size:22px;}p{color:#CBD5E1;line-height:1.6;font-size:14px;}</style></head>' +
    '<body><div class="card"><h1>Service Temporarily Paused</h1>' +
    '<p>This web application is currently inactive. Please contact the developer / administrator to renew or reactivate the service.</p>' +
    '</div></body></html>';
}
