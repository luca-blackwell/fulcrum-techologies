// Change the pump shaft and see everything it touches. Standard shaft formulas
// (torsion plus bending, von Mises) with typical published material values.
export const MATERIALS = [
  { id: '1045', name: 'Carbon steel', grade: '1045 cold drawn', yield: 530, density: 7.85, perKg: 2.4, cut: 1, leadDays: 0, rust: 'Rusts in salt water' },
  { id: '316', name: 'Stainless steel', grade: '316 annealed', yield: 240, density: 8.0, perKg: 7.6, cut: 1.55, leadDays: 0, rust: 'Handles salt water' },
  { id: '17-4', name: 'High-strength stainless', grade: '17-4 PH H900', yield: 1170, density: 7.8, perKg: 13.5, cut: 1.7, leadDays: 2, rust: 'Good against rust' },
];
// The load the BW-200 shaft carries: 15 kW at 1,750 rpm, plus side load from the impeller.
const LOAD = { kW: 15, rpm: 1750, side: 900, arm: 0.11, length: 0.46, peak: 1.8 };

export function shaft(mat, dmm) {
  const d = dmm / 1000;
  const torque = LOAD.kW * 1000 / (2 * Math.PI * LOAD.rpm / 60) * LOAD.peak;    // N·m
  const bend = LOAD.side * LOAD.arm;                                            // N·m
  const tau = 16 * torque / (Math.PI * d ** 3), sigma = 32 * bend / (Math.PI * d ** 3);
  const stress = Math.sqrt(sigma ** 2 + 3 * tau ** 2) * 2 / 1e6;                // MPa, ×2 for the keyway
  const kg = Math.PI / 4 * (d + 0.004) ** 2 * LOAD.length * mat.density * 1000; // bar is 4 mm oversize
  return { torque, stress, safety: mat.yield / stress, kg, cost: kg * mat.perKg, runFactor: mat.cut * (0.55 + 0.45 * (dmm / 32)) };
}
export const NEEDED = 2; // the shaft must be at least twice as strong as the load
