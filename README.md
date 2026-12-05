DayFit inventory app (clothes): purchases, sales, returns, customer debts, receipts, barcode scanning, users and two-phone sync, in Arabic and English.

Every push to main builds Store.apk and publishes it under Releases.

This repo is also the template for Mina's other inventory apps: `APP_ACT` at the top of the store-activity block in `index.html` picks one of the 70 shop types in `ACTS` (fields, unit, expiry/batch and serial/IMEI tracking). `tests/run_all.sh` runs the headless-Chrome tests.

The same push also builds Store-Setup.exe, the Windows 10/11 version (folder `desktop/`), and adds it to the same release.

The same push also builds Store-Demo-Setup.exe: the same app with `window.__DEMO` set (7-day trial then read only, 20 items, 30 invoices, backup/export/sync/users/reset locked, sample goods on first opening). It installs beside the full version with its own data.
The phone demo is StoreDemo.apk (app id com.mina.store.demo, its own data, a month of sample data). Its name sorts after Store.apk on purpose: older app versions update from the first .apk they find.

The launcher name (phone icon, Windows shortcut) is the default shop name in `fresh()` in `index.html`.
