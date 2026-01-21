import React from 'react';
import { AnalysisResult } from '../types';

interface ResultsCardProps {
  result: AnalysisResult;
  onClose: () => void;
}

const ResultsCard: React.FC<ResultsCardProps> = ({ result, onClose }) => {
  return (
    <div className="w-full bg-white rounded-2xl shadow-xl overflow-hidden animate-fade-in-up p-6 flex flex-col items-center text-center">
      
      {/* Status Icon */}
      <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-4 ${result.isApproved ? 'bg-green-100' : 'bg-red-100'}`}>
        {result.isApproved ? (
          <svg className="w-12 h-12 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        ) : (
          <svg className="w-12 h-12 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        )}
      </div>

      {/* Main Status Text */}
      <h2 className={`text-3xl font-bold mb-2 ${result.isApproved ? 'text-green-700' : 'text-red-700'}`}>
        {result.isApproved ? 'PRE-APROBADO' : 'NO VIABLE'}
      </h2>

      <p className="text-slate-600 mb-6">
        {result.isApproved 
          ? 'Enhorabuena, su perfil cumple con los requisitos de riesgo.' 
          : 'Lo sentimos, la operación no cumple con los criterios de riesgo actuales.'}
      </p>

      {/* Rejection Reasons - ONLY show if not approved */}
      {!result.isApproved && result.rejectionReasons.length > 0 && (
        <div className="w-full bg-red-50 p-4 rounded-xl border border-red-100 mb-6 text-left">
          <p className="font-bold text-red-800 mb-2 text-sm uppercase tracking-wide">Motivos del rechazo:</p>
          <ul className="list-disc list-inside text-red-700 space-y-1 text-sm">
            {result.rejectionReasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Close Button to Reveal Actions */}
      <button 
        onClick={onClose}
        className="w-full py-3 bg-slate-800 text-white rounded-xl font-semibold hover:bg-slate-700 transition transform active:scale-95"
      >
        Entendido, ver opciones
      </button>

    </div>
  );
};

export default ResultsCard;