export interface LoginResponse {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  roles: string[];
  token_type: string;
  username: string;
}

export interface AccessTokenResponse {
  accessToken: string;
  expiration: number;
  refreshToken: string;
  name: string;
  authenticated: boolean;
}

export interface Account {
  id: number;
  name: string;
  type: string;
  iban?: string;
  bic?: string;
  bankConnectionId?: number;
  subCategoryId?: number;
  isHidden?: boolean;
  balance?: number;
  currency?: string;
  contraAccountId?: number;
  depotIds?: number[];
  activeAssets?: number;
  bankName?: string;
  bankConnectionType?: string;
  bankConnectionStatus?: AccountBankConnectionStatus;
  hasSynchronizationIssues?: boolean;
  lastSyncDate?: string;
  lastAutoSyncDate?: string;
  lastManualSyncDate?: string;
  initialBalanceDate?: string;
}

export interface AccountBankConnectionStatus {
  status?: string;
}

export interface AccountList {
  accounts: Account[];
}

export interface DateValuePair {
  date: string;
  value: number;
}

export interface DateValuePairList {
  dateValuePairs: DateValuePair[];
}

export interface InvestmentQuote {
  last?: number;
  lastDateTime?: string;
  isToday?: boolean;
  stockExchangeName?: string;
  quoteProvider?: string;
  currency?: string;
  changeAbs?: number;
  changePercentAbs?: number;
  lastEUR?: number;
}

export interface InvestmentQuoteAndValuation {
  quote?: InvestmentQuote;
  currentMarketValue?: number;
  currentMarketValueAC?: number;
  returnOnInvestment?: number;
  returnOnInvestmentAC?: number;
  returnOnInvestmentInPercent?: number;
  returnOnInvestmentInPercentAC?: number;
}

export interface InvestmentV2 {
  id: number;
  name: string;
  standardisedName?: string;
  isin?: string;
  wkn?: string;
  tickerSymbol?: string;
  hasValidTickerSymbol?: boolean;
  quoteProvider?: string;
  type: string;
  literalType?: string;
  currency: string;
  quoteNotation?: string;
  numberOfLots?: number;
  numberOfLotsFromBank?: number;
  purchasePrice?: number;
  purchasePriceAC?: number;
  purchasePriceFromBank?: number;
  purchaseValue?: number;
  purchaseValueAC?: number;
  exchangeRate?: number;
  quoteAndValuation?: InvestmentQuoteAndValuation;
  depotId?: number;
  accountName?: string;
}

export interface PageableInvestmentV2List {
  investments: InvestmentV2[];
  paging?: PagingInfo;
}

// Gainers/Losers (v1 investment shape)
export interface InvestmentV1Quote {
  last?: number;
  lastEUR?: number;
  lastDateTime?: string;
  currency?: string;
  changeAbs?: number;
  changeAbsEUR?: number;
  changePercentAbs?: number;
  changeAbsTotal?: number;
  changeAbsTotalEUR?: number;
  stockExchangeName?: string;
}

export interface InvestmentV1 {
  id: number;
  name: string;
  standardisedName?: string;
  isin?: string;
  wkn?: string;
  type: string;
  currency: string;
  numberOfLots?: number;
  quote?: InvestmentV1Quote;
  purchasePrice?: number;
  purchaseValue?: number;
  currentMarketValue?: number;
  currentMarketValueAC?: number;
  returnOnInvestment?: number;
  returnOnInvestmentAC?: number;
  returnOnInvestmentInPercent?: number;
  returnOnInvestmentInPercentAC?: number;
}

export interface PageableInvestmentList {
  investments: InvestmentV1[];
  paging?: PagingInfo;
}

export interface TwrorAndCashFlowResult {
  date: string;
  twror: number;
  purchaseValue?: number;
  currentMarketValue?: number;
  valuationGainInPercent?: number;
  valuationGainAbs?: number;
  cashBalance?: number;
  cashFlow?: number;
  cashFlowSum?: number;
}

export interface PortfolioPerformanceResult {
  twrorResults?: TwrorAndCashFlowResult[];
  [key: string]: unknown;
}

export interface PortfolioPerformanceResultList {
  portfolioPerformanceResults: PortfolioPerformanceResult[];
}

export interface InvestmentPerformanceRecord {
  currentMarketValue?: number;
  cashFlowSum?: number;
  irr?: number;
  irrWithDividends?: number;
  ror?: number;
  twror?: number;
  twrorWithDividends?: number;
}

export interface InvestmentPerformance {
  holdingTimeInYears?: number;
  inInvestmentCurrency?: InvestmentPerformanceRecord;
  inAccountCurrency?: InvestmentPerformanceRecord;
}

export interface InvestmentReference {
  id: number;
  name?: string;
  isin?: string;
  wkn?: string;
  tickerSymbol?: string;
  type?: string;
  currency?: string;
  numberOfLots?: number;
}

export interface AbsoluteReturn {
  investmentReference?: InvestmentReference;
  absoluteReturn?: number;
  absoluteReturnInPercent?: number;
  startDate?: string;
}

export interface AbsoluteReturnList {
  absoluteReturns: AbsoluteReturn[];
}

export interface RealizedGainByYear {
  year: number;
  totalGrossGain?: number;
  totalNetGain?: number;
  grossTradingGain?: number;
  netTradingGain?: number;
  grossDividendGain?: number;
  netDividendGain?: number;
  grossInterestGain?: number;
  netInterestGain?: number;
  grossOtherGain?: number;
  netOtherGain?: number;
  taxRefund?: number;
}

export interface RealizedGainByYearList {
  realizedGainsByYear: RealizedGainByYear[];
}

export interface BookingInvestment {
  id: number;
  name: string;
  standardisedName?: string;
  isin?: string;
  wkn?: string;
  type?: string;
  tickerSymbol?: string;
  quoteProvider?: string;
  currency?: string;
  numberOfLots?: number;
}

export interface SplitExecution {
  id?: number;
  splitId?: number;
  splitDate?: string;
  ratioFrom?: number;
  ratioTo?: number;
  isReverse?: boolean;
  numberOfLotsBeforeSplit?: number;
  securityPriceBeforeSplit?: number;
  entryQuoteBeforeSplit?: number;
}

export interface Booking {
  id: number;
  depotId?: number;
  externalId?: string;
  type: string;
  amount?: number;
  numberOfLots?: number;
  valueDate?: string;
  bankBookingDate?: string;
  securityPrice?: number;
  entryQuote?: number;
  exchangeRate?: number;
  taxAmount?: number;
  commission?: number;
  investment?: BookingInvestment;
  dataConsistencyStatus?: string;
  dataSource?: string;
  splits?: SplitExecution[];
  comment?: string;
}

export interface PageableBookingList {
  bookings: Booking[];
  paging?: PagingInfo;
}

export interface Transaction {
  id: number;
  accountId?: number;
  externalId?: string;
  type: string;
  amount?: number;
  valueDate?: string;
  bankBookingDate?: string;
  currency?: string;
  counterpartName?: string;
  counterpartIban?: string;
  purpose?: string;
  comment?: string;
  taxAmount?: number;
  dataQualityStatus?: string;
  isRegular?: boolean;
  isInterAccountTransfer?: boolean;
  transactionHistoryMismatchWarning?: TransactionHistoryMismatchWarning;
}

export interface TransactionHistoryMismatchWarning {
  startOfBankingHistory?: string;
  accountId?: number;
}

export interface PageableTransactionList {
  transactions: Transaction[];
  paging?: PagingInfo;
}

export interface HistoricQuoteEntry {
  date: string;
  value: number;
}

/** historicQuotes is a map: tickerSymbol → DateValuePair[] */
export interface HistoricQuoteList {
  historicQuotes: Record<string, HistoricQuoteEntry[]>;
}

export interface QuoteV2 {
  tickerSymbol?: string;
  currency?: string;
  priceUnit?: string;
  last?: number;
  lastDateTime?: string;
  ask?: number;
  askDateTime?: string;
  bid?: number;
  bidDateTime?: string;
  changeAbs?: number;
  changePercentAbs?: number;
  changeToday?: number;
  changePercentToday?: number;
  decimals?: number;
  stockExchangeName?: string;
}

export interface QuoteList {
  quotes: QuoteV2[];
}

export interface ExchangeRate {
  from: string;
  to: string;
  date: string;
  rate: number;
}

export interface Dividend {
  investment?: InvestmentReference;
  isin: string;
  date: string;
  numberOfLots?: number;
  dividendPerShare?: number;
  dividendPerShareAC?: number;
  exchangeRate?: number;
  grossAmount?: number;
  grossAmountAC?: number;
  taxRate?: number;
  taxAmount?: number;
  taxAmountAC?: number;
  netAmount?: number;
  netAmountAC?: number;
  currency: string;
  existingTransaction?: unknown;
  bookingId?: number;
}

export interface DividendList {
  dividends: Dividend[];
}

export interface Fund {
  id?: number;
  isin: string;
  wkn?: string;
  name?: string;
  type?: string;
  category?: string;
  subCategory?: string;
  fundCurrency?: string;
  emitter?: string;
  productFamilyName?: string;
  riskLevelSrri?: number;
  lastUpdatedAt?: string;
}

export interface UserProfile {
  id?: number;
  userId?: number;
  reportingCurrency?: string;
  investmentReportFrequency?: number;
  investmentVisibility?: string;
  isTrackingEnabled?: boolean;
  emailNotification?: boolean;
}

export interface CustomProperty {
  key: string;
  value?: Record<string, unknown>;
}

export interface CustomPropertyList {
  customProperties: CustomProperty[];
}

export interface PagingInfo {
  page: number;
  perPage: number;
  pageCount: number;
  totalCount: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  paging?: PagingInfo;
}
