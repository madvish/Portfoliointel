import type { MarketCapBucket } from "../../types/portfolio";

export interface NseStockMeta {
  name: string;
  sector: string;
  marketCapBucket: MarketCapBucket;
}

export const NSE_CATALOG: Record<string, NseStockMeta> = {
  TCS: { name: "Tata Consultancy Services", sector: "IT Services", marketCapBucket: "Large" },
  INFY: { name: "Infosys", sector: "IT Services", marketCapBucket: "Large" },
  HCLTECH: { name: "HCL Technologies", sector: "IT Services", marketCapBucket: "Large" },
  PERSISTENT: { name: "Persistent Systems", sector: "IT Services", marketCapBucket: "Mid" },
  SRF: { name: "SRF Limited", sector: "Chemicals", marketCapBucket: "Large" },
  DEEPAKNTR: { name: "Deepak Nitrite", sector: "Chemicals", marketCapBucket: "Mid" },
  PIIND: { name: "PI Industries", sector: "Chemicals", marketCapBucket: "Large" },
  SUNPHARMA: { name: "Sun Pharmaceutical", sector: "Healthcare", marketCapBucket: "Large" },
  CIPLA: { name: "Cipla", sector: "Healthcare", marketCapBucket: "Large" },
  DRREDDY: { name: "Dr. Reddy's Laboratories", sector: "Healthcare", marketCapBucket: "Large" },
  LUPIN: { name: "Lupin", sector: "Healthcare", marketCapBucket: "Mid" },
  GRANULES: { name: "Granules India", sector: "Healthcare", marketCapBucket: "Small" },
  RELIANCE: { name: "Reliance Industries", sector: "Energy", marketCapBucket: "Large" },
  ONGC: { name: "Oil & Natural Gas Corp", sector: "Energy", marketCapBucket: "Large" },
  NTPC: { name: "NTPC Limited", sector: "Energy", marketCapBucket: "Large" },
  TATAPOWER: { name: "Tata Power", sector: "Energy", marketCapBucket: "Large" },
  COALINDIA: { name: "Coal India", sector: "Energy", marketCapBucket: "Large" },
  HDFCBANK: { name: "HDFC Bank", sector: "Financials", marketCapBucket: "Large" },
  ICICIBANK: { name: "ICICI Bank", sector: "Financials", marketCapBucket: "Large" },
  SBIN: { name: "State Bank of India", sector: "Financials", marketCapBucket: "Large" },
  KOTAKBANK: { name: "Kotak Mahindra Bank", sector: "Financials", marketCapBucket: "Large" },
  BANKBARODA: { name: "Bank of Baroda", sector: "Financials", marketCapBucket: "Large" },
  CHOLAFIN: { name: "Cholamandalam Inv & Fin", sector: "Financials", marketCapBucket: "Large" },
  SHRIRAMFIN: { name: "Shriram Finance", sector: "Financials", marketCapBucket: "Large" },
  BEL: { name: "Bharat Electronics", sector: "Industrials", marketCapBucket: "Large" },
  BHEL: { name: "Bharat Heavy Electricals", sector: "Industrials", marketCapBucket: "Large" },
  LT: { name: "Larsen & Toubro", sector: "Industrials", marketCapBucket: "Large" },
  EICHERMOT: { name: "Eicher Motors", sector: "Auto & Ancillaries", marketCapBucket: "Large" },
  FORCEMOT: { name: "Force Motors", sector: "Auto & Ancillaries", marketCapBucket: "Small" },
  MOTHERSON: { name: "Samvardhana Motherson", sector: "Auto & Ancillaries", marketCapBucket: "Large" },
  TMCV: { name: "Tata Motors (CV)", sector: "Auto & Ancillaries", marketCapBucket: "Large" },
  TMPV: { name: "Tata Motors Passenger Vehicles", sector: "Auto & Ancillaries", marketCapBucket: "Large" },
  HINDUNILVR: { name: "Hindustan Unilever", sector: "Consumer Staples", marketCapBucket: "Large" },
  ITCHOTELS: { name: "ITC Hotels", sector: "Hospitality", marketCapBucket: "Mid" },
  LEMONTREE: { name: "Lemon Tree Hotels", sector: "Hospitality", marketCapBucket: "Small" },
  NATIONALUM: { name: "National Aluminium", sector: "Metals", marketCapBucket: "Mid" },
};

export function lookupNseMeta(ticker: string): NseStockMeta | undefined {
  return NSE_CATALOG[ticker.trim().toUpperCase()];
}
