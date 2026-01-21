export enum LoanSystem {
  FRENCH = 'French',
  AMERICAN = 'American',
}

export interface LoanData {
  monthlyIncome: number;
  homeValue: number;
  loanAmount: number;
  loanType: LoanSystem;
  years: number;
  interestRate: number;
  location: string;    
  otherLoans: number;  
  existingMortgage: number; // New field: Remaining mortgage on the property
}

export interface AnalysisResult {
  monthlyPayment: number;
  totalPayment: number;
  totalInterest: number;
  ltvRatio: number; // Loan to Value
  dtiRatio: number; // Debt to Income
  isApproved: boolean;
  rejectionReasons: string[];
}

export interface ExtractedDataResponse {
  monthlyIncome: number;
  homeValue: number;
  loanAmount: number;
  loanType: string;
  years: number;
  interestRate: number;
  location: string;
  otherLoans: number;
  existingMortgage: number;
}