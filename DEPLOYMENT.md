# Google Apps Script Deployment Guide

## Files Included
- `Setup.gs` — Creates the 7 Google Sheets (`Products`, `Categories`, `Customers`, `Quotations`, `Orders`, `Payments`, `ShopSettings`), creates public/private Google Drive folders, and seeds sample products.
- `Code.gs` — Web App router (`doGet`), server-side admin authorization (`requireAdmin_`), public showroom APIs, and admin CRUD/payment APIs.
- `Styles.html` — Responsive mobile-first industrial showroom CSS (Dark Navy, White, Metallic Grey, Orange accent).
- `Index.html` & `JavaScript.html` — Customer showroom (Home, Photo Catalogue, Custom Quotation Form, EN/HI bilingual support).
- `Admin.html` & `AdminJavaScript.html` — Owner Admin Dashboard (KPIs, Products, Quotations, Orders & Payments, QR Codes, Settings).

## Step-by-Step Deployment

1. **Create Google Sheet**: Go to [sheets.google.com](https://sheets.google.com) and create a new blank spreadsheet (e.g., `Fabrication Shop Database`).
2. **Open Apps Script**: In the spreadsheet, click **Extensions > Apps Script**.
3. **Add All Files**:
   - Rename default `Code.gs` or replace its contents with `Code.gs`.
   - Click `+` > **Script** to add `Setup` (paste `Setup.gs`).
   - Click `+` > **HTML** to add `Styles`, `Index`, `JavaScript`, `Admin`, and `AdminJavaScript` (paste each matching `.html` file; Apps Script automatically omits the `.html` extension in the sidebar).
   - Save all files (`Ctrl+S`).
4. **Run Initialization**:
   - Open `Setup.gs` in the editor, select `initializeDatabase` in the top toolbar dropdown, and click **Run**.
5. **Authorize Permissions**:
   - Click **Review permissions**, choose your Google account, click **Advanced > Go to ... (unsafe)**, and click **Allow**.
   - Verify that 7 sheets were created in your Google Sheet and `FabricationShop_Assets` was created in your Google Drive.
6. **Deploy Customer Web App**:
   - Click **Deploy > New deployment** > gear icon > **Web app**.
   - Description: `Customer Showroom`
   - **Execute as**: `Me (your@email.com)`
   - **Who has access**: `Anyone`
   - Click **Deploy** and copy the **Customer Web App URL**.
7. **Deploy Owner Admin Web App (Secure Access)**:
   - Click **Deploy > New deployment** > gear icon > **Web app**.
   - Description: `Owner Admin Dashboard`
   - **Execute as**: `User accessing the web app`
   - **Who has access**: `Only myself`
   - Click **Deploy** and copy the **Admin Web App URL**.
   - Open the Admin URL with `?page=admin` appended at the end (e.g., `https://script.google.com/macros/s/.../exec?page=admin`).
   - Go to **Settings**, paste the **Customer Web App URL** from Step 6, update your Shop Name/Phone/WhatsApp/Address, and click **Save Shop Settings**.
8. **Generate Catalogue QR Codes**:
   - In the Admin Dashboard, open the **QR Codes** tab, verify the Customer Web App URL, and download or print QR cards for your shop counter.
9. **Test Customer Quotation Submission**:
   - Open the Customer Web App URL on your phone, browse the catalogue, select a design, fill out the quotation form with a test photo, and submit. Verify the `QT-1001` confirmation and check the `Quotations` sheet.
10. **Test Admin Quotation Management**:
    - Refresh the Admin Dashboard, open **Quotations**, click **Review / Quote**, enter pricing, set status to **Order Confirmed**, save, and test **Send Quotation on WhatsApp**.
11. **Test Payment Reminders**:
    - Open **Orders & Payments**, click **Payments**, record an advance payment, verify the automatic remaining balance calculation, and click **Send Payment Reminder** to preview the WhatsApp message.
