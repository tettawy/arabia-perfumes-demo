# Arabia Perfumes (Demo)

A demo perfume store with a customer storefront and an admin dashboard, built with plain HTML, CSS and JavaScript. No framework and no libraries.

The interface is in Arabic (right to left), because it is a demo for an Arabic-speaking market.

## What is inside

**Storefront** (`index.html`)
- Product catalog with filters, and a page for each perfume with its notes pyramid, longevity and sillage.
- A "find your perfume" quiz and a fragrance-family wheel.
- Sample sets, and a gift box with a 3D preview.
- Cart with a gift option, free shipping above a set amount, and coupons.
- Ordering through WhatsApp, payment on delivery, and order tracking.

**Admin dashboard** (`admin.html`)
- Home screen with sales charts.
- Order management with stages and ready-made WhatsApp messages for the customer.
- Customers, a product editor with image upload and live preview, offers and coupons, and settings.

## Try it

- Admin demo password: `1234`. It is for the demo only and is not real protection.
- Open the store in one tab and the dashboard in another tab of the same browser. A new order shows up in the dashboard right away, and price or product changes show up in the store.

## Notes

- Data is stored in the browser (localStorage). A real version needs a database so orders from customers' phones reach the shop.
- All products, names and reviews are sample data.
- A smaller, single-page version is in [perfume-store-demo](https://github.com/tettawy/perfume-store-demo).

## Tech

`HTML` · `CSS` · `JavaScript` (no dependencies)
