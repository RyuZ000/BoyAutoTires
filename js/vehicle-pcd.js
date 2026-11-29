/* ============================================================
   "Find wheels for your car": car brand -> model -> bolt pattern (PCD).
   Used by the wheel finder on preview-home.html. The finder lists the wheels
   whose size text has this PCD (js/wheel-size.js).
   Only common models sold in Thailand; the shop still checks the car before fitting.
   To add a car: add { model, pcd } under its brand (PCD written like 5H114.3).
   ============================================================ */
const VEHICLE_PCD = [
  { brand: 'Toyota', models: [
    { model: 'Hilux Revo', pcd: '6H139.7' },
    { model: 'Hilux Vigo', pcd: '6H139.7' },
    { model: 'Fortuner', pcd: '6H139.7' },
    { model: 'Commuter', pcd: '6H139.7' },
    { model: 'Camry', pcd: '5H114.3' },
    { model: 'Corolla Altis', pcd: '5H114.3' },
    { model: 'Corolla Cross', pcd: '5H114.3' },
    { model: 'C-HR', pcd: '5H114.3' },
    { model: 'Alphard', pcd: '5H114.3' },
    { model: 'Yaris / Yaris Ativ', pcd: '4H100' },
    { model: 'Vios', pcd: '4H100' },
  ] },
  { brand: 'Isuzu', models: [
    { model: 'D-Max', pcd: '6H139.7' },
    { model: 'MU-X', pcd: '6H139.7' },
  ] },
  { brand: 'Ford', models: [
    { model: 'Ranger / Raptor', pcd: '6H139.7' },
    { model: 'Everest', pcd: '6H139.7' },
    { model: 'Focus', pcd: '5H108' },
    { model: 'Mustang', pcd: '5H114.3' },
  ] },
  { brand: 'Mitsubishi', models: [
    { model: 'Triton', pcd: '6H139.7' },
    { model: 'Pajero Sport', pcd: '6H139.7' },
    { model: 'Xpander', pcd: '5H114.3' },
  ] },
  { brand: 'Nissan', models: [
    { model: 'Navara', pcd: '6H114.3' },
    { model: 'Terra', pcd: '6H114.3' },
    { model: 'Almera', pcd: '4H100' },
  ] },
  { brand: 'Honda', models: [
    { model: 'Civic', pcd: '5H114.3' },
    { model: 'Accord', pcd: '5H114.3' },
    { model: 'CR-V', pcd: '5H114.3' },
    { model: 'HR-V', pcd: '5H114.3' },
    { model: 'City', pcd: '4H100' },
    { model: 'Jazz', pcd: '4H100' },
  ] },
  { brand: 'Mazda', models: [
    { model: 'Mazda3', pcd: '5H114.3' },
    { model: 'CX-3', pcd: '5H114.3' },
    { model: 'CX-30', pcd: '5H114.3' },
    { model: 'CX-5', pcd: '5H114.3' },
    { model: 'BT-50 (2021+)', pcd: '6H139.7' },
    { model: 'Mazda2', pcd: '4H100' },
  ] },
  { brand: 'BYD', models: [
    { model: 'Atto 3', pcd: '5H114.3' },
    { model: 'Seal', pcd: '5H114.3' },
  ] },
  { brand: 'Tesla', models: [
    { model: 'Model 3', pcd: '5H114.3' },
    { model: 'Model Y', pcd: '5H114.3' },
  ] },
  { brand: 'Lexus', models: [
    { model: 'ES / IS / NX / RX', pcd: '5H114.3' },
  ] },
  { brand: 'Mercedes-Benz', models: [
    { model: 'C-Class / E-Class / GLC', pcd: '5H112' },
  ] },
  { brand: 'BMW', models: [
    { model: '3 Series / 5 Series / X3 (2019+)', pcd: '5H112' },
    { model: '3 Series / 5 Series / X3 (before 2019)', pcd: '5H120' },
  ] },
  { brand: 'Volvo', models: [
    { model: 'XC40 / XC60 / XC90', pcd: '5H108' },
  ] },
];
