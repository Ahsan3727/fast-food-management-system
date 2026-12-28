/**
 * Seed script — creates an admin user, a rider user, sample categories
 * and menu items. Run once after first deployment.
 *
 * Usage: node seed.js
 *   (from apps/api directory with .env present)
 */

import 'dotenv/config';
import mongoose from 'mongoose';
import argon2 from 'argon2';

const MONGO_URI = process.env.MONGO_URI;
if (!MONGO_URI) { console.error('MONGO_URI not set'); process.exit(1); }

const adminRawPass = process.env.SEED_ADMIN_PASSWORD;
const riderRawPass = process.env.SEED_RIDER_PASSWORD;
const custRawPass  = process.env.SEED_CUSTOMER_PASSWORD;
if (!adminRawPass || !riderRawPass || !custRawPass) {
  console.error('Set SEED_ADMIN_PASSWORD, SEED_RIDER_PASSWORD, and SEED_CUSTOMER_PASSWORD env vars before running seed.mjs');
  process.exit(1);
}

await mongoose.connect(MONGO_URI);
console.log('Connected to MongoDB:', mongoose.connection.name);

// ── Schemas ─────────────────────────────────────
const UserSchema = new mongoose.Schema({ name: String, phone: String, email: String, password: String, role: String }, { timestamps: true });
const CategorySchema = new mongoose.Schema({ name: String, icon: String, sortOrder: Number, isActive: { type: Boolean, default: true } }, { timestamps: true });
const MenuItemSchema = new mongoose.Schema({ name: String, description: String, categoryId: String, basePrice: Number, originalPrice: { type: Number, default: null }, isDeal: { type: Boolean, default: false }, dealBadge: String, emoji: String, isAvailable: { type: Boolean, default: true }, sizes: Array, addOns: Array }, { timestamps: true });

const User = mongoose.model('User', UserSchema);
const Category = mongoose.model('Category', CategorySchema);
const MenuItem = mongoose.model('MenuItem', MenuItemSchema);

// ── Users ────────────────────────────────────────
const adminPass = await argon2.hash(adminRawPass);
const riderPass = await argon2.hash(riderRawPass);
const custPass  = await argon2.hash(custRawPass);

const [admin, rider, customer] = await Promise.all([
  User.findOneAndUpdate({ phone: '+923001111111' }, { name: 'Admin', phone: '+923001111111', password: adminPass, role: 'admin' }, { upsert: true, new: true }),
  User.findOneAndUpdate({ phone: '+923002222222' }, { name: 'Test Rider', phone: '+923002222222', password: riderPass, role: 'rider' }, { upsert: true, new: true }),
  User.findOneAndUpdate({ phone: '+923003333333' }, { name: 'Test Customer', phone: '+923003333333', password: custPass, role: 'customer' }, { upsert: true, new: true }),
]);

console.log('Admin seeded:', admin.phone);
console.log('Rider seeded:', rider.phone);
console.log('Customer seeded:', customer.phone);

// ── Categories ───────────────────────────────────
const cats = await Promise.all([
  Category.findOneAndUpdate({ name: 'Deals' },    { name: 'Deals',    icon: '', sortOrder: 0 }, { upsert: true, new: true }),
  Category.findOneAndUpdate({ name: 'Burgers' },  { name: 'Burgers',  icon: '', sortOrder: 1 }, { upsert: true, new: true }),
  Category.findOneAndUpdate({ name: 'Pizza' },    { name: 'Pizza',    icon: '', sortOrder: 2 }, { upsert: true, new: true }),
  Category.findOneAndUpdate({ name: 'Drinks' },   { name: 'Drinks',   icon: '', sortOrder: 3 }, { upsert: true, new: true }),
  Category.findOneAndUpdate({ name: 'Desserts' }, { name: 'Desserts', icon: '', sortOrder: 4 }, { upsert: true, new: true }),
]);

console.log('Categories seeded:', cats.map(c => c.name).join(', '));

// ── Menu Items (prices in paisa) ─────────────────
const dealsId    = cats[0]._id.toString();
const burgerId   = cats[1]._id.toString();
const pizzaId    = cats[2]._id.toString();
const drinkId    = cats[3]._id.toString();
const dessertId  = cats[4]._id.toString();

const items = [
  { name: 'Zinger Box Deal', description: 'Crispy Zinger Burger + Regular Fries + 345ml Drink', categoryId: dealsId, basePrice: 65000, originalPrice: 82000, isDeal: true, dealBadge: 'Best Value', emoji: '', addOns: [{ label: 'Extra Cheese', price: 5000 }, { label: 'Garlic Mayo Dip', price: 4000 }] },
  { name: 'Duo Burger Feast', description: '2 Classic Burgers + 2 Drinks + Large Loaded Fries', categoryId: dealsId, basePrice: 115000, originalPrice: 145000, isDeal: true, dealBadge: 'Duo Combo', emoji: '' },
  { name: 'Family Pizza Deal', description: 'Large BBQ Chicken Pizza + 4 Garlic Breads + 1.5L Drink', categoryId: dealsId, basePrice: 185000, originalPrice: 230000, isDeal: true, dealBadge: 'Family Deal', emoji: '' },
  { name: 'Classic Burger', description: 'Beef patty, lettuce, tomato, special sauce', categoryId: burgerId, basePrice: 35000, originalPrice: 45000, isDeal: true, dealBadge: 'Hot Deal', emoji: '', sizes: [{ label: 'Regular', price: 35000 }, { label: 'Double', price: 55000 }], addOns: [{ label: 'Extra Cheese', price: 5000 }, { label: 'Bacon', price: 8000 }] },
  { name: 'Zinger Burger', description: 'Crispy chicken fillet with jalapeños', categoryId: burgerId, basePrice: 40000, isDeal: false, originalPrice: null, emoji: '' },
  { name: 'Margherita Pizza', description: 'Classic tomato base with mozzarella', categoryId: pizzaId, basePrice: 65000, isDeal: false, originalPrice: null, emoji: '', sizes: [{ label: 'Small', price: 65000 }, { label: 'Large', price: 95000 }] },
  { name: 'BBQ Chicken Pizza', description: 'BBQ sauce, chicken, red onion', categoryId: pizzaId, basePrice: 80000, isDeal: false, originalPrice: null, emoji: '' },
  { name: 'Pepsi 500ml', description: 'Chilled carbonated drink', categoryId: drinkId, basePrice: 8000, isDeal: false, originalPrice: null, emoji: '' },
  { name: 'Mango Milkshake', description: 'Fresh mango blended with milk', categoryId: drinkId, basePrice: 15000, isDeal: false, originalPrice: null, emoji: '' },
  { name: 'Chocolate Brownie', description: 'Warm fudge brownie with ice cream', categoryId: dessertId, basePrice: 20000, isDeal: false, originalPrice: null, emoji: '' },
];

for (const item of items) {
  await MenuItem.findOneAndUpdate({ name: item.name }, item, { upsert: true, new: true });
}
console.log('Menu items seeded:', items.map(i => i.name).join(', '));

await mongoose.disconnect();
console.log('Seed complete!');
