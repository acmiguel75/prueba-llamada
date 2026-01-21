import { LoanData, AnalysisResult, LoanSystem } from '../types';

export const calculateLoanViability = (data: LoanData): AnalysisResult => {
  const { loanAmount, years, interestRate, loanType, monthlyIncome, homeValue, otherLoans, existingMortgage } = data;
  
  const monthlyRate = interestRate / 100 / 12;
  const totalMonths = years * 12;
  
  let monthlyPayment = 0;
  let totalPayment = 0;

  if (loanType === LoanSystem.FRENCH) {
    // P = L * (r * (1 + r)^n) / ((1 + r)^n - 1)
    if (monthlyRate === 0) {
        monthlyPayment = loanAmount / totalMonths;
    } else {
        monthlyPayment = loanAmount * (monthlyRate * Math.pow(1 + monthlyRate, totalMonths)) / (Math.pow(1 + monthlyRate, totalMonths) - 1);
    }
    totalPayment = monthlyPayment * totalMonths;
  } else {
    // American: Pay interest only every month, pay principal at the end.
    // Monthly = Loan * MonthlyRate
    monthlyPayment = loanAmount * monthlyRate;
    totalPayment = (monthlyPayment * totalMonths) + loanAmount;
  }

  const totalInterest = totalPayment - loanAmount;

  // LTV: Loan To Value
  // Formula updated: (New Loan Amount + Existing Mortgage Balance) / Home Value
  const totalDebtOnAsset = loanAmount + (existingMortgage || 0);
  const ltvRatio = (totalDebtOnAsset / homeValue) * 100;

  // DTI: Debt To Income ((NewMortgage + OtherLoans) / MonthlyIncome)
  // We add existing monthly debts to the new mortgage payment to check total capacity.
  // Note: We assume 'otherLoans' includes the monthly payment of the existing mortgage if it wasn't stripped out, 
  // but for safety in this model, we treat 'otherLoans' as personal loans/cards and 'monthlyPayment' as the new debt.
  const totalMonthlyObligations = monthlyPayment + (otherLoans || 0);
  const dtiRatio = (totalMonthlyObligations / monthlyIncome) * 100;

  // Rules:
  // LTV < 34% (Total debt on asset / Asset Value)
  // DTI < 35%
  const isLtvValid = ltvRatio < 34;
  const isDtiValid = dtiRatio < 35;
  const isApproved = isLtvValid && isDtiValid;

  const rejectionReasons: string[] = [];
  
  if (!isLtvValid) {
    if (existingMortgage > 0) {
        rejectionReasons.push(`La suma del nuevo préstamo más la hipoteca previa (${ltvRatio.toFixed(2)}% del valor) supera el límite del 34%.`);
    } else {
        rejectionReasons.push(`El ratio Préstamo/Tasación (${ltvRatio.toFixed(2)}%) excede el límite del 34%.`);
    }
  }
  
  if (!isDtiValid) {
      rejectionReasons.push(`El ratio Endeudamiento (${dtiRatio.toFixed(2)}%) excede el límite del 35% (incluyendo otros pagos).`);
  }

  return {
    monthlyPayment,
    totalPayment,
    totalInterest,
    ltvRatio,
    dtiRatio,
    isApproved,
    rejectionReasons
  };
};