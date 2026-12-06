export const ASSET_CLASSES = ["Forex", "Indices", "Metals", "Energies", "Crypto"];

export const INSTRUMENTS = [
  {
    symbol: "EUR/USD",
    name: "Euro / US Dollar",
    assetClass: "Forex",
    tag: "FX MAJOR",
    price: 1.08262,
    digits: 5,
    pipSize: 0.0001,
    pipValue: 10,
    spreads: { prime: 1.2, pro: 1.0, elite: 0.8 },
    contractSize: 100000,
    marginRate: 0.0025,
    change: 0.08,
    volatility: 0.00012,
  },
  {
    symbol: "GBP/USD",
    name: "British Pound / US Dollar",
    assetClass: "Forex",
    tag: "FX MAJOR",
    price: 1.2988,
    digits: 5,
    pipSize: 0.0001,
    pipValue: 10,
    spreads: { prime: 1.4, pro: 1.2, elite: 0.9 },
    contractSize: 100000,
    marginRate: 0.0025,
    change: 0.12,
    volatility: 0.00014,
  },
  {
    symbol: "USD/JPY",
    name: "US Dollar / Japanese Yen",
    assetClass: "Forex",
    tag: "FX MAJOR",
    price: 160.68,
    digits: 3,
    pipSize: 0.01,
    pipValue: 6.2,
    spreads: { prime: 1.6, pro: 1.4, elite: 1.1 },
    contractSize: 100000,
    marginRate: 0.0025,
    change: -0.11,
    volatility: 0.00011,
  },
  {
    symbol: "EUR/GBP",
    name: "Euro / British Pound",
    assetClass: "Forex",
    tag: "FX MINOR",
    price: 0.83342,
    digits: 5,
    pipSize: 0.0001,
    pipValue: 12.6,
    spreads: { prime: 1.4, pro: 1.2, elite: 0.9 },
    contractSize: 100000,
    marginRate: 0.0025,
    change: -0.04,
    volatility: 0.0001,
  },
  {
    symbol: "AUD/USD",
    name: "Australian Dollar / US Dollar",
    assetClass: "Forex",
    tag: "FX MAJOR",
    price: 0.64812,
    digits: 5,
    pipSize: 0.0001,
    pipValue: 10,
    spreads: { prime: 1.5, pro: 1.3, elite: 1.0 },
    contractSize: 100000,
    marginRate: 0.0025,
    change: 0.19,
    volatility: 0.00016,
  },
  {
    symbol: "US500.c",
    name: "S&P 500 Index",
    assetClass: "Indices",
    tag: "INDEX",
    price: 7297.07,
    digits: 2,
    pipSize: 1,
    pipValue: 10,
    spreads: { prime: 5.5, pro: 4.5, elite: 3.5 },
    contractSize: 10,
    marginRate: 0.01,
    change: -1.47,
    volatility: 0.00035,
  },
  {
    symbol: "US100.c",
    name: "NASDAQ 100 Index",
    assetClass: "Indices",
    tag: "INDEX",
    price: 25648.4,
    digits: 2,
    pipSize: 1,
    pipValue: 10,
    spreads: { prime: 2.0, pro: 1.7, elite: 1.4 },
    contractSize: 10,
    marginRate: 0.01,
    change: -1.82,
    volatility: 0.00042,
  },
  {
    symbol: "DJ30.c",
    name: "Dow Jones 30",
    assetClass: "Indices",
    tag: "INDEX",
    price: 48120.6,
    digits: 1,
    pipSize: 1,
    pipValue: 10,
    spreads: { prime: 3.2, pro: 2.7, elite: 2.2 },
    contractSize: 10,
    marginRate: 0.01,
    change: -0.64,
    volatility: 0.0003,
  },
  {
    symbol: "DE40.c",
    name: "DAX 40 Index",
    assetClass: "Indices",
    tag: "INDEX",
    price: 24018.3,
    digits: 1,
    pipSize: 1,
    pipValue: 10,
    spreads: { prime: 4.0, pro: 3.4, elite: 2.8 },
    contractSize: 10,
    marginRate: 0.01,
    change: 0.28,
    volatility: 0.00033,
  },
  {
    symbol: "XAU/USD",
    name: "Gold Spot",
    assetClass: "Metals",
    tag: "METAL",
    price: 3794.59,
    digits: 2,
    pipSize: 0.1,
    pipValue: 10,
    spreads: { prime: 2.4, pro: 2.1, elite: 1.8 },
    contractSize: 100,
    marginRate: 0.01,
    change: 1.64,
    volatility: 0.00028,
  },
  {
    symbol: "XAG/USD",
    name: "Silver Spot",
    assetClass: "Metals",
    tag: "METAL",
    price: 44.212,
    digits: 3,
    pipSize: 0.01,
    pipValue: 50,
    spreads: { prime: 3.0, pro: 2.6, elite: 2.2 },
    contractSize: 5000,
    marginRate: 0.01,
    change: 2.11,
    volatility: 0.0005,
  },
  {
    symbol: "XPT/USD",
    name: "Platinum Spot",
    assetClass: "Metals",
    tag: "METAL",
    price: 1246.8,
    digits: 2,
    pipSize: 0.1,
    pipValue: 10,
    spreads: { prime: 4.5, pro: 3.8, elite: 3.2 },
    contractSize: 100,
    marginRate: 0.01,
    change: 0.74,
    volatility: 0.0004,
  },
  {
    symbol: "XPD/USD",
    name: "Palladium Spot",
    assetClass: "Metals",
    tag: "METAL",
    price: 1082.4,
    digits: 2,
    pipSize: 0.1,
    pipValue: 10,
    spreads: { prime: 6.0, pro: 5.0, elite: 4.2 },
    contractSize: 100,
    marginRate: 0.01,
    change: -0.36,
    volatility: 0.00055,
  },
  {
    symbol: "USOIL.c",
    name: "WTI Crude Oil",
    assetClass: "Energies",
    tag: "ENERGY",
    price: 78.12,
    digits: 2,
    pipSize: 0.01,
    pipValue: 10,
    spreads: { prime: 4.0, pro: 3.4, elite: 2.8 },
    contractSize: 1000,
    marginRate: 0.02,
    change: 0.61,
    volatility: 0.0004,
  },
  {
    symbol: "UKOIL.c",
    name: "Brent Crude Oil",
    assetClass: "Energies",
    tag: "ENERGY",
    price: 82.1,
    digits: 2,
    pipSize: 0.01,
    pipValue: 10,
    spreads: { prime: 1.8, pro: 1.5, elite: 1.2 },
    contractSize: 1000,
    marginRate: 0.02,
    change: 0.52,
    volatility: 0.00035,
  },
  {
    symbol: "XNGUSD",
    name: "Natural Gas",
    assetClass: "Energies",
    tag: "ENERGY",
    price: 3.204,
    digits: 3,
    pipSize: 0.001,
    pipValue: 100,
    spreads: { prime: 3.0, pro: 2.6, elite: 2.1 },
    contractSize: 10000,
    marginRate: 0.03,
    change: -1.24,
    volatility: 0.0008,
  },
  {
    symbol: "BTC/USD",
    name: "Bitcoin CFD",
    assetClass: "Crypto",
    tag: "CRYPTO",
    price: 96420,
    digits: 1,
    pipSize: 1,
    pipValue: 1,
    spreads: { prime: 3.5, pro: 3.0, elite: 2.5 },
    contractSize: 1,
    marginRate: 0.1,
    change: 2.31,
    volatility: 0.0009,
  },
  {
    symbol: "ETH/USD",
    name: "Ethereum CFD",
    assetClass: "Crypto",
    tag: "CRYPTO",
    price: 3418.6,
    digits: 2,
    pipSize: 0.1,
    pipValue: 1,
    spreads: { prime: 2.5, pro: 2.1, elite: 1.8 },
    contractSize: 1,
    marginRate: 0.1,
    change: 1.42,
    volatility: 0.0011,
  },
  {
    symbol: "SOL/USD",
    name: "Solana CFD",
    assetClass: "Crypto",
    tag: "CRYPTO",
    price: 191.44,
    digits: 2,
    pipSize: 0.01,
    pipValue: 1,
    spreads: { prime: 2.0, pro: 1.7, elite: 1.4 },
    contractSize: 1,
    marginRate: 0.1,
    change: 3.08,
    volatility: 0.0014,
  },
  {
    symbol: "XRP/USD",
    name: "XRP CFD",
    assetClass: "Crypto",
    tag: "CRYPTO",
    price: 2.3512,
    digits: 4,
    pipSize: 0.0001,
    pipValue: 1,
    spreads: { prime: 1.5, pro: 1.3, elite: 1.0 },
    contractSize: 1,
    marginRate: 0.1,
    change: -0.84,
    volatility: 0.0016,
  },
];

export const INSTRUMENT_MAP = INSTRUMENTS.reduce((acc, inst) => {
  acc[inst.symbol] = inst;
  return acc;
}, {});

export function getInstrument(symbol) {
  return INSTRUMENT_MAP[symbol];
}

// Daily change for display: "+0.42%" / "−1.10%", arrows ("▲ 0.42%") on request, "—" without a live quote.
export function formatChange(value, arrows = false) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  if (arrows) return `${n >= 0 ? "▲" : "▼"} ${Math.abs(n).toFixed(2)}%`;
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;
}

export function formatPrice(price, digits = 2) {
  if (price === null || price === undefined || !Number.isFinite(Number(price))) return "—";
  return Number(price).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatMoney(value, digits = 2) {
  return Number(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function positionPnl(position, currentPrice) {
  const inst = getInstrument(position.symbol);
  if (!inst) return 0;
  const direction = position.side === "buy" ? 1 : -1;
  return ((currentPrice - position.entry_price) / inst.pipSize) * inst.pipValue * position.lots * direction;
}

export function requiredMargin(symbol, lots, price) {
  const inst = getInstrument(symbol);
  if (!inst) return 0;
  return lots * inst.contractSize * price * inst.marginRate;
}

export function bidAsk(symbol, price, tier = "prime") {
  const inst = getInstrument(symbol);
  const half = (inst.spreads[tier] * inst.pipSize) / 2;
  return { bid: price - half, ask: price + half };
}