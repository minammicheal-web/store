DayFit inventory app (clothes): purchases, sales, returns, customer debts, receipts, barcode scanning, users and two-phone sync, in Arabic and English.

Every push to main builds Store.apk and publishes it under Releases.

This repo is also the template for Mina's other inventory apps: `APP_ACT` at the top of the store-activity block in `index.html` picks one of the 70 shop types in `ACTS` (fields, unit, expiry/batch and serial/IMEI tracking). `tests/run_all.sh` runs the headless-Chrome tests.
