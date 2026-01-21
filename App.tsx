import React, { useState, useEffect, useRef } from 'react';
import MicrophoneButton from './components/MicrophoneButton';
import ResultsCard from './components/ResultsCard';
import { analyzeAudio, playTextToSpeech, initializeAudioContext, stopCurrentAudio } from './services/geminiService';
import { calculateLoanViability } from './utils/calculations';
import { LoanData, AnalysisResult, LoanSystem } from './types';

// Icons
const PhoneIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-white" viewBox="0 0 20 20" fill="currentColor">
    <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z" />
  </svg>
);

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" xmlns="http://www.w3.org/2000/svg">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.008-.57-.008-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
  </svg>
);

const App: React.FC = () => {
  const [callStatus, setCallStatus] = useState<'idle' | 'calling' | 'speaking_intro' | 'listening' | 'analyzing' | 'speaking_result' | 'completed'>('idle');
  const [viewMode, setViewMode] = useState<'report' | 'actions'>('report');
  const [loanData, setLoanData] = useState<LoanData | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clientName, setClientName] = useState<string>('');
  
  // Audio contexts
  const ringtoneContextRef = useRef<AudioContext | null>(null);
  
  const BUSINESS_WHATSAPP_NUMBER = "34600000000"; 

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const name = params.get('nombre') || params.get('name');
    if (name) setClientName(name);
  }, []);

  // --- RINGTONE LOGIC ---
  const startRingtone = () => {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContextClass();
      ringtoneContextRef.current = ctx;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.frequency.value = 425; 
      osc.connect(gain);
      gain.connect(ctx.destination);

      const t0 = ctx.currentTime;
      
      // OPTIMIZED RINGTONE PATTERN
      // Shorter cycle to minimize silence gaps: 1.2s ON, 1.8s OFF (Total 3s)
      const pulseDuration = 3.0; 
      const beepDuration = 1.2;
      
      for (let i = 0; i < 30; i++) {
        const start = t0 + (i * pulseDuration);
        const end = start + beepDuration; 
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.5, start + 0.05);
        gain.gain.setValueAtTime(0.5, end - 0.05);
        gain.gain.linearRampToValueAtTime(0, end);
      }

      osc.start();
    } catch (e) {
      console.error("Could not start ringtone", e);
    }
  };

  const stopRingtone = () => {
    if (ringtoneContextRef.current) {
      try {
        ringtoneContextRef.current.close();
      } catch(e) { console.error(e); }
      ringtoneContextRef.current = null;
    }
  };

  const getIntroText = () => {
    const greeting = clientName ? `Hola ${clientName},` : "Hola,";
    return `${greeting} soy Miguel, asesor de Ahora Capital. Atención: solo gestionamos préstamos con garantía hipotecaria. Si no aportas una vivienda o local como garantía, no podremos ayudarte. Para el estudio necesito saber: 1. Dónde está la garantía, 2. Cuánto vale, 3. Qué importe necesitas, 4. Tus ingresos y 5. Si pagas otros préstamos. Además, si la garantía ya tiene una hipoteca, necesito saber cuánto queda por pagar para analizarlo. Pulsa el botón para hablar, y recuerda volver a pulsarlo cuando termines.`;
  };

  const startCall = async () => {
    // 1. Init main audio context immediately
    initializeAudioContext(); 
    
    setCallStatus('calling');
    setError(null);
    setLoanData(null);
    setAnalysisResult(null);
    setViewMode('report');

    // 2. Start ringtone
    startRingtone();

    // 3. SHORT Artificial delay (1s) just to ensure we hear at least one tone
    await new Promise(resolve => setTimeout(resolve, 1000));

    // 4. Immediately start generating speech. 
    await speakIntro();
  };

  const speakIntro = async () => {
    const text = getIntroText();
    
    // Safety timeout reduced
    const safetyTimeout = setTimeout(() => stopRingtone(), 8000);

    try {
      await playTextToSpeech(text, () => {
        clearTimeout(safetyTimeout);
        stopRingtone();
        setCallStatus('speaking_intro');
      });
      setCallStatus('listening');
    } catch (e) {
      clearTimeout(safetyTimeout);
      stopRingtone();
      setCallStatus('listening'); 
    }
  };

  const handleAudioRecorded = async (blob: Blob) => {
    setCallStatus('analyzing');
    
    // MUCH SHORTER waiting message for speed
    const waitingText = "Un momento, lo estoy revisando.";
    const waitingMessagePromise = playTextToSpeech(waitingText);
    
    try {
      // Run analysis in parallel
      const [extractedPartial] = await Promise.all([
        analyzeAudio(blob),
        waitingMessagePromise
      ]);

      const forcedData: LoanData = {
        monthlyIncome: extractedPartial.monthlyIncome || 0,
        homeValue: extractedPartial.homeValue || 0,
        loanAmount: extractedPartial.loanAmount || 0,
        location: extractedPartial.location || 'No especificada',
        otherLoans: extractedPartial.otherLoans || 0,
        existingMortgage: extractedPartial.existingMortgage || 0,
        years: 10,                 
        interestRate: 12,          
        loanType: LoanSystem.FRENCH 
      };

      setLoanData(forcedData);
      const result = calculateLoanViability(forcedData);
      setAnalysisResult(result);

      // --- SPEAK RESULT ---
      setCallStatus('speaking_result');

      const greeting = clientName ? `${clientName}, ` : "";
      let analysisText = "";

      if (result.isApproved) {
        analysisText = `${greeting}soy Miguel de nuevo. Buenas noticias, la operación es viable y tu perfil correcto.`;
        if (forcedData.existingMortgage > 0) {
           analysisText += " He descontado la hipoteca previa.";
        }
      } else {
        analysisText = `${greeting}soy Miguel. He revisado los datos y la operación no es viable actualmente por riesgos.`;
      }
      
      const nextStepText = " Tienes el informe en pantalla.";

      await playTextToSpeech(analysisText + nextStepText);

      // --- SHOW REPORT ---
      setCallStatus('completed');

    } catch (err: any) {
      console.error(err);
      setError("No he podido entender los datos. Inténtalo de nuevo.");
      setCallStatus('listening');
    }
  };

  const reset = () => {
    stopRingtone(); 
    stopCurrentAudio(); // Ensure silence
    setCallStatus('idle');
    setLoanData(null);
    setAnalysisResult(null);
    setViewMode('report');
  };

  const getWhatsAppLink = () => {
    if (!analysisResult || !loanData) return "#";
    
    const statusIcon = analysisResult.isApproved ? "✅" : "❌";
    const statusText = analysisResult.isApproved ? "PRE-APROBADO" : "NO VIABLE";
    const nameStr = clientName || "Cliente Web";

    const text = `*NUEVO REPORTE DE VIABILIDAD - AHORA CAPITAL* 📄
----------------------------
👤 *Nombre:* ${nameStr}
📍 *Ubicación:* ${loanData.location}
💰 *Ingresos Mes:* ${loanData.monthlyIncome}€
🏠 *Valor Garantía:* ${loanData.homeValue}€
🏦 *Hipoteca Previa:* ${loanData.existingMortgage}€
📉 *Otros Préstamos:* ${loanData.otherLoans}€
💵 *Solicita:* ${loanData.loanAmount}€
----------------------------
*RESULTADO:* ${statusIcon} ${statusText}
----------------------------
Solicito contacto para revisar detalles.`;

    return `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="flex flex-col h-full w-full bg-slate-900 relative">
      
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-slate-800 to-slate-950 -z-10"></div>

      <div className="pt-8 pb-4 px-4 flex justify-between items-center text-slate-300 text-sm">
        <div className="flex items-center space-x-1">
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"/></svg>
          <span>End-to-end encrypted</span>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-start pt-6 px-4 overflow-hidden">
        
        {/* Avatar Area */}
        <div className={`relative transition-all duration-500 ${callStatus === 'completed' ? 'scale-0 h-0 mb-0 opacity-0' : 'mb-6 opacity-100'}`}>
          {/* Professional Avatar Image */}
          <div className="w-32 h-32 rounded-full border-4 border-slate-800 shadow-2xl relative z-10 overflow-hidden bg-slate-800">
             <img 
               src="https://images.unsplash.com/photo-1560250097-0b93528c311a?ixlib=rb-4.0.3&auto=format&fit=crop&w=256&q=80" 
               alt="Miguel"
               className="w-full h-full object-cover"
             />
          </div>
          {(callStatus === 'speaking_intro' || callStatus === 'speaking_result' || callStatus === 'calling' || callStatus === 'analyzing') && (
            <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-green-500 rounded-full border-2 border-slate-800 animate-pulse z-20"></div>
          )}
          {(callStatus === 'speaking_intro' || callStatus === 'speaking_result' || callStatus === 'calling' || callStatus === 'analyzing') && (
             <div className="absolute inset-0 rounded-full border-4 border-blue-500/30 animate-ping"></div>
          )}
        </div>

        {/* Text Status */}
        {callStatus !== 'completed' && (
          <>
            <h1 className="text-2xl font-semibold text-white mb-2">
              {clientName ? `Hola, ${clientName}` : 'Ahora Capital'}
            </h1>
            <p className="text-slate-400 text-lg animate-pulse font-medium text-center max-w-xs">
              {callStatus === 'idle' && "Contactar con Miguel"}
              {callStatus === 'calling' && "Llamando..."}
              {callStatus === 'speaking_intro' && "Miguel te explica las condiciones..."}
              {callStatus === 'listening' && "Miguel te escucha..."}
              {callStatus === 'analyzing' && "Miguel está analizando tu caso..."}
              {callStatus === 'speaking_result' && "Miguel te da el resultado..."}
            </p>
          </>
        )}

        {/* Dynamic Content Area */}
        <div className="w-full max-w-md mt-4 flex-1 flex flex-col items-center min-h-0 relative">
          
          {callStatus === 'idle' && (
            <button 
              onClick={startCall}
              className="mt-8 bg-green-500 hover:bg-green-600 text-white rounded-full p-6 shadow-lg transition-transform hover:scale-110"
            >
              <PhoneIcon />
            </button>
          )}

          {(callStatus === 'listening' || callStatus === 'speaking_intro' || callStatus === 'analyzing' || callStatus === 'speaking_result') && (
            <div className="mt-8 flex flex-col items-center space-y-6">
               <div className={`transform transition-all duration-500 ${callStatus === 'speaking_result' ? 'scale-0 opacity-0' : 'scale-125 opacity-100'}`}>
                 <MicrophoneButton 
                    onAudioRecorded={handleAudioRecorded}
                    isProcessing={callStatus === 'analyzing'}
                 />
               </div>
            </div>
          )}

          {callStatus === 'completed' && analysisResult && (
             <div className="w-full h-full flex flex-col justify-center animate-fade-in">
                
                {/* MODE: REPORT */}
                {viewMode === 'report' && (
                  <ResultsCard 
                    result={analysisResult} 
                    onClose={() => setViewMode('actions')} 
                  />
                )}

                {/* MODE: ACTIONS (WhatsApp ONLY) */}
                {viewMode === 'actions' && (
                   <div className="animate-fade-in flex flex-col space-y-4 w-full">
                      <div className="text-center text-white mb-4">
                        <h2 className="text-2xl font-bold mb-2">Informe Listo</h2>
                        <p className="text-slate-400">Vuelve al chat para enviar los resultados</p>
                      </div>

                      <a 
                        href={getWhatsAppLink()}
                        className="w-full flex items-center justify-center space-x-3 py-5 bg-green-600 rounded-2xl text-white text-lg font-bold hover:bg-green-500 transition shadow-xl transform hover:-translate-y-1"
                      >
                        <WhatsAppIcon />
                        <span>Volver a WhatsApp</span>
                      </a>
                      
                      <button 
                        onClick={reset} 
                        className="w-full py-4 text-slate-400 font-medium hover:text-white transition mt-4"
                      >
                        Empezar de nuevo
                      </button>
                   </div>
                )}
             </div>
          )}
           
          {error && (
            <div className="mt-4 p-3 bg-red-900/50 border border-red-500/50 rounded text-red-200 text-sm text-center">
              {error}
            </div>
          )}
        </div>
      </div>

      {callStatus !== 'idle' && callStatus !== 'completed' && (
        <div className="pb-10 flex justify-center w-full bg-gradient-to-t from-slate-900 to-transparent pt-10">
          <button 
            onClick={reset}
            className="bg-red-500 p-4 rounded-full shadow-lg hover:bg-red-600 transition-transform hover:scale-105"
          >
            <div className="transform rotate-135">
               <PhoneIcon />
            </div>
          </button>
        </div>
      )}

    </div>
  );
};

export default App;