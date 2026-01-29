
import React, { useState, useEffect, useRef } from 'react';
import { Module, Page, UserProfile, WeeklyPlan, TrafficRule, RoadSign, QuizQuestion } from './types';
import { FitLogicService } from './geminiService';

const fitService = new FitLogicService();

// --- IndexedDB Offline Video Support ---
const DB_NAME = 'FitLogicDB';
const STORE_NAME = 'videos';

async function getDB() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveVideoOffline(id: string, blob: Blob) {
  const db = await getDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put(blob, id);
  return new Promise((resolve) => { tx.oncomplete = resolve; });
}

async function getOfflineVideo(id: string): Promise<string | null> {
  const db = await getDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => {
      const blob = request.result;
      resolve(blob ? URL.createObjectURL(blob) : null);
    };
    request.onerror = () => resolve(null);
  });
}

// Fixed aistudio declaration to match the expected AIStudio interface from the environment.
interface AIStudio {
  hasSelectedApiKey(): Promise<boolean>;
  openSelectKey(): Promise<void>;
}

declare global {
  interface Window {
    aistudio: AIStudio;
  }
}

const LOAD_MESSAGES = [
  "Synthesizing Tutorials...",
  "Calibrating Performance...",
  "Rendering 3D Logic...",
  "Optimizing Bio-Feedback...",
  "Finalizing Ultra-HD Form..."
];

export default function App() {
  const [activeModule, setActiveModule] = useState<Module>(Module.Fitness);
  const [page, setPage] = useState<Page>(Page.Dashboard);
  const [profile, setProfile] = useState<UserProfile>({
    name: 'User',
    goal: 'Build Muscle',
    location: 'Home',
    religion: 'None',
    dietType: 'Everything'
  });

  // Fitness State
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [scannedFood, setScannedFood] = useState<any>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantQuery, setAssistantQuery] = useState('');
  const [assistantResponse, setAssistantResponse] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [videoData, setVideoData] = useState<{url: string, blob: Blob, id: string} | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [loadMsgIdx, setLoadMsgIdx] = useState(0);
  const [expandedExercise, setExpandedExercise] = useState<string | null>(null);

  // Traffic State
  const [trafficRules, setTrafficRules] = useState<TrafficRule[]>([]);
  const [roadSigns, setRoadSigns] = useState<RoadSign[]>([]);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [currentQuizIdx, setCurrentQuizIdx] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  const currentDayIdx = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1;

  useEffect(() => {
    if (activeModule === Module.Fitness) refreshPlan();
    else if (activeModule === Module.Traffic) loadTrafficContent();
  }, [profile.location, profile.goal, activeModule]);

  useEffect(() => {
    let interval: any;
    if (videoLoading) {
      interval = setInterval(() => setLoadMsgIdx(p => (p + 1) % LOAD_MESSAGES.length), 4000);
    }
    return () => clearInterval(interval);
  }, [videoLoading]);

  const refreshPlan = async () => {
    setLoading(true);
    try {
      const plan = await fitService.getWeeklyPlan(profile);
      setWeeklyPlan(plan);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const loadTrafficContent = async () => {
    setLoading(true);
    try {
      const content = await fitService.getTrafficContent();
      setTrafficRules(content.rules);
      setRoadSigns(content.signs);
      const quiz = await fitService.getQuiz();
      setQuizQuestions(quiz);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const handleVideoRequest = async (subject: string, type: 'exercise' | 'meal') => {
    const videoId = `${type}_${subject.replace(/\s+/g, '_').toLowerCase()}`;
    const offlineUrl = await getOfflineVideo(videoId);
    
    if (offlineUrl) {
      setVideoData({ url: offlineUrl, blob: new Blob(), id: videoId });
      return;
    }

    if (!(await window.aistudio.hasSelectedApiKey())) {
      await window.aistudio.openSelectKey();
    }
    setVideoLoading(true);
    try {
      const prompt = type === 'exercise' 
        ? `Educational workout video showing ${subject} with perfect form. 9:16 aspect ratio.`
        : `Cooking tutorial for healthy ${subject}. Clear 9:16 vertical video.`;
      const data = await fitService.generateVideo(prompt);
      setVideoData({ ...data, id: videoId });
    } catch (e) { alert("Video generation failed."); }
    finally { setVideoLoading(false); }
  };

  const saveToOffline = async () => {
    if (videoData) {
      await saveVideoOffline(videoData.id, videoData.blob);
      alert("Tutorial saved for offline access!");
    }
  };

  const downloadVideo = () => {
    if (!videoData) return;
    const a = document.createElement('a');
    a.href = videoData.url;
    a.download = `fitlogic_${videoData.id}.mp4`;
    a.click();
  };

  const askCoach = async (query: string) => {
    setAssistantOpen(true);
    setAssistantLoading(true);
    setAssistantResponse('');
    setAssistantQuery(query);
    try {
      const resp = await fitService.chatWithCoach(query, `Goal: ${profile.goal}, Env: ${profile.location}`);
      setAssistantResponse(resp || 'Coach is processing your logic.');
    } catch (e) { setAssistantResponse('Coach is offline.'); }
    finally { setAssistantLoading(false); }
  };

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const startScanner = async () => {
    setPage(Page.Scanner);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (e) { setPage(Page.Dashboard); }
  };

  const stopScanner = () => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
    }
  };

  const scanMeal = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    canvasRef.current.width = videoRef.current.videoWidth;
    canvasRef.current.height = videoRef.current.videoHeight;
    ctx?.drawImage(videoRef.current, 0, 0);
    const b64 = canvasRef.current.toDataURL('image/jpeg').split(',')[1];
    setLoading(true);
    try {
      const res = await fitService.scanFood(b64);
      setScannedFood(res);
    } catch (e) { alert("Scan failed."); }
    finally { setLoading(false); }
  };

  const handleQuizAnswer = (idx: number) => {
    if (idx === quizQuestions[currentQuizIdx].correctAnswer) setQuizScore(s => s + 1);
    if (currentQuizIdx < quizQuestions.length - 1) setCurrentQuizIdx(i => i + 1);
    else setQuizFinished(true);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col max-w-md mx-auto shadow-2xl relative font-sans">
      <header className="p-6 bg-slate-950/90 backdrop-blur-2xl sticky top-0 z-50 flex justify-between items-center border-b border-white/5">
        <div className="flex items-center space-x-3">
          <button 
            onClick={() => { setActiveModule(activeModule === Module.Fitness ? Module.Traffic : Module.Fitness); setPage(Page.Dashboard); }}
            className="w-12 h-12 bg-lime-400 rounded-2xl flex items-center justify-center font-black text-slate-950 text-xl shadow-lg active:scale-90 transition-transform"
          >
            {activeModule === Module.Fitness ? '🏋️' : '🚦'}
          </button>
          <div>
            <h1 className="text-xl font-black italic tracking-tighter text-white uppercase">{activeModule === Module.Fitness ? 'FitLogic AI' : 'RoadSafe Academy'}</h1>
            <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest">{page}</p>
          </div>
        </div>
        <button onClick={() => setPage(Page.Profile)} className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center">
           <svg className="w-5 h-5 text-slate-400" fill="currentColor" viewBox="0 0 20 20"><path d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z"/></svg>
        </button>
      </header>

      <main className="flex-1 overflow-y-auto pb-40 scrollbar-hide">
        {loading && (
          <div className="absolute inset-0 z-[100] bg-slate-950/90 flex flex-col items-center justify-center">
            <div className="w-12 h-12 border-4 border-lime-400 border-t-transparent rounded-full animate-spin"></div>
            <p className="mt-4 text-lime-400 font-black text-[10px] uppercase tracking-widest">Processing Knowledge...</p>
          </div>
        )}

        {/* --- Fitness Module Views --- */}
        {activeModule === Module.Fitness && (
          <>
            {page === Page.Dashboard && (
              <div className="p-6 space-y-8 animate-in fade-in duration-500">
                <div className="bg-gradient-to-br from-lime-400 to-lime-600 rounded-[3rem] p-10 text-slate-950 shadow-2xl relative overflow-hidden">
                   <div className="relative z-10">
                     <h2 className="text-5xl font-black italic tracking-tighter leading-none mb-4 uppercase">Protocol</h2>
                     <p className="text-[10px] font-black uppercase tracking-widest text-slate-950/60 mb-6">{profile.goal} // {profile.location} Mode</p>
                     <button onClick={() => setProfile(p => ({...p, location: p.location === 'Home' ? 'Gym' : 'Home'}))} className="bg-slate-950 text-white px-8 py-4 rounded-full font-black text-xs uppercase shadow-xl flex items-center space-x-3">
                       <span>To {profile.location === 'Home' ? 'Gym' : 'Home'}</span>
                       <span className="text-lime-400">🔄</span>
                     </button>
                   </div>
                   <div className="absolute -right-8 -bottom-8 text-[12rem] opacity-20 rotate-12">💪</div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div onClick={() => setPage(Page.Weekly)} className="bg-slate-900/60 p-8 rounded-[2.5rem] border border-slate-800 text-center active:scale-95 transition-all cursor-pointer">
                    <div className="text-4xl mb-3">📅</div>
                    <p className="font-black text-[10px] uppercase tracking-widest text-slate-400">7-Day Plan</p>
                  </div>
                  <div onClick={startScanner} className="bg-slate-900/60 p-8 rounded-[2.5rem] border border-slate-800 text-center active:scale-95 transition-all cursor-pointer">
                    <div className="text-4xl mb-3">🤳</div>
                    <p className="font-black text-[10px] uppercase tracking-widest text-slate-400">Food Scan</p>
                  </div>
                </div>
                {weeklyPlan && (
                  <section className="bg-slate-900/40 p-8 rounded-[3rem] border border-slate-800 space-y-6">
                    <div className="flex items-center space-x-4">
                      <span className="text-3xl">{weeklyPlan.days[currentDayIdx].workout.isRestDay ? '🧘' : '🔥'}</span>
                      <div>
                        <p className="text-xs font-black uppercase text-slate-400 tracking-widest">Today's Focus</p>
                        <h4 className="text-lg font-black italic text-white uppercase">{weeklyPlan.days[currentDayIdx].workout.title}</h4>
                      </div>
                    </div>
                    <button onClick={() => setPage(Page.Weekly)} className="w-full bg-slate-800/60 py-4 rounded-2xl font-black text-[10px] uppercase border border-white/5">Start Training</button>
                  </section>
                )}
              </div>
            )}
            {page === Page.Weekly && weeklyPlan && (
              <div className="p-6 space-y-8 animate-in slide-in-from-bottom duration-500">
                 {weeklyPlan.days.map((day, dIdx) => (
                   <div key={day.day} className={`p-8 rounded-[3rem] border transition-all ${dIdx === currentDayIdx ? 'bg-slate-900 border-lime-400/30 shadow-xl scale-100' : 'bg-slate-900/30 border-slate-800 opacity-80 scale-95'}`}>
                     <div className="flex justify-between items-center mb-6">
                       <h3 className="text-2xl font-black italic uppercase text-white">{day.day}</h3>
                       {day.workout.isRestDay && <span className="bg-indigo-500/20 text-indigo-400 text-[8px] font-black px-3 py-1 rounded-full uppercase tracking-tighter">Recovery</span>}
                     </div>
                     <section className="space-y-4">
                       {day.workout.exercises.map((ex, eIdx) => (
                         <div key={eIdx} className="bg-slate-950/40 p-4 rounded-3xl border border-white/5 space-y-3">
                            <div className="flex items-center justify-between">
                               <div onClick={() => setExpandedExercise(expandedExercise === ex.name ? null : ex.name)} className="cursor-pointer">
                                  <p className="font-black text-xs text-slate-200">{ex.name}</p>
                                  <p className="text-[9px] text-slate-600 uppercase font-bold">{ex.sets} × {ex.reps}</p>
                               </div>
                               <div className="flex items-center space-x-2">
                                 <button onClick={() => handleVideoRequest(ex.name, 'exercise')} className="p-3 bg-white/5 rounded-xl text-lg hover:bg-white/10">🎥</button>
                                 <button onClick={() => askCoach(`How to perform ${ex.name}?`)} className="p-3 bg-lime-400/5 rounded-xl text-lime-400">✨</button>
                               </div>
                            </div>
                            {expandedExercise === ex.name && (
                              <p className="p-3 bg-slate-900/60 rounded-xl text-[10px] text-slate-400 leading-relaxed animate-in slide-in-from-top-2">{ex.instructions}</p>
                            )}
                         </div>
                       ))}
                     </section>
                   </div>
                 ))}
              </div>
            )}
          </>
        )}

        {/* --- Traffic Module Views --- */}
        {activeModule === Module.Traffic && (
          <div className="p-6 space-y-8 animate-in slide-in-from-left duration-500">
            {page === Page.Dashboard && (
              <div className="grid grid-cols-2 gap-4">
                <div onClick={() => setPage(Page.TrafficRules)} className="bg-blue-600 p-8 rounded-[2.5rem] shadow-xl text-center active:scale-95 transition-all cursor-pointer">
                   <div className="text-4xl mb-3">📜</div>
                   <p className="font-black text-[10px] uppercase text-white">The Rules</p>
                </div>
                <div onClick={() => setPage(Page.RoadSigns)} className="bg-amber-500 p-8 rounded-[2.5rem] shadow-xl text-center active:scale-95 transition-all cursor-pointer">
                   <div className="text-4xl mb-3">🚸</div>
                   <p className="font-black text-[10px] uppercase text-white">Road Signs</p>
                </div>
                <div onClick={() => setPage(Page.SafetyTips)} className="bg-emerald-600 p-8 rounded-[2.5rem] shadow-xl text-center active:scale-95 transition-all cursor-pointer">
                   <div className="text-4xl mb-3">🛡️</div>
                   <p className="font-black text-[10px] uppercase text-white">Safety Tips</p>
                </div>
                <div onClick={() => { setPage(Page.Quiz); setQuizFinished(false); setCurrentQuizIdx(0); setQuizScore(0); }} className="bg-rose-600 p-8 rounded-[2.5rem] shadow-xl text-center active:scale-95 transition-all cursor-pointer">
                   <div className="text-4xl mb-3">📝</div>
                   <p className="font-black text-[10px] uppercase text-white">License Quiz</p>
                </div>
              </div>
            )}

            {page === Page.TrafficRules && (
              <div className="space-y-6">
                {trafficRules.map((rule, idx) => (
                  <div key={idx} className="bg-slate-900/60 p-8 rounded-[3rem] border border-slate-800 space-y-4">
                    <h3 className="text-xl font-black text-white italic uppercase">{rule.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{rule.content}</p>
                  </div>
                ))}
                <button onClick={() => setPage(Page.Dashboard)} className="w-full bg-slate-800 py-5 rounded-full font-black uppercase text-xs">Back to Hub</button>
              </div>
            )}

            {page === Page.RoadSigns && (
              <div className="space-y-6">
                {roadSigns.map((sign, idx) => (
                  <div key={idx} className="bg-slate-900/60 p-6 rounded-3xl border border-slate-800 flex items-center space-x-6">
                    <div className="text-5xl bg-white/5 w-20 h-20 rounded-2xl flex items-center justify-center border border-white/10">{sign.symbol}</div>
                    <div className="flex-1">
                      <span className={`text-[8px] font-black uppercase px-2 py-1 rounded-full ${sign.type === 'Warning' ? 'bg-amber-500/20 text-amber-500' : sign.type === 'Mandatory' ? 'bg-rose-500/20 text-rose-500' : 'bg-blue-500/20 text-blue-500'}`}>{sign.type}</span>
                      <h4 className="font-black text-white uppercase mt-1">{sign.name}</h4>
                      <p className="text-[10px] text-slate-500">{sign.meaning}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {page === Page.Quiz && (
              <div className="space-y-8">
                {!quizFinished ? (
                  quizQuestions.length > 0 && (
                    <div className="bg-slate-900/60 p-10 rounded-[3.5rem] border border-slate-800 space-y-8">
                      <div className="space-y-2">
                        <p className="text-[10px] font-black text-lime-400 uppercase tracking-widest">Question {currentQuizIdx + 1}/{quizQuestions.length}</p>
                        <h3 className="text-2xl font-black text-white leading-tight">{quizQuestions[currentQuizIdx].question}</h3>
                      </div>
                      <div className="space-y-4">
                        {quizQuestions[currentQuizIdx].options.map((opt, i) => (
                          <button key={i} onClick={() => handleQuizAnswer(i)} className="w-full text-left p-6 bg-slate-950 border border-white/5 rounded-3xl font-bold text-sm hover:border-lime-400 hover:text-lime-400 transition-all active:scale-95">{opt}</button>
                        ))}
                      </div>
                    </div>
                  )
                ) : (
                  <div className="bg-lime-400 p-12 rounded-[4rem] text-slate-950 text-center space-y-6 shadow-2xl">
                    <h3 className="text-5xl font-black uppercase italic tracking-tighter">Score: {quizScore}</h3>
                    <p className="font-black uppercase tracking-widest text-[10px] opacity-60">Road Safety Performance</p>
                    <button onClick={() => setPage(Page.Dashboard)} className="w-full bg-slate-950 text-white py-6 rounded-full font-black uppercase">Continue Academy</button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* --- Global Feature: Scanner --- */}
        {page === Page.Scanner && (activeModule === Module.Fitness) && (
          <div className="flex flex-col h-full bg-black relative">
             <button onClick={() => { stopScanner(); setPage(Page.Dashboard); }} className="absolute top-10 left-10 z-[70] bg-white/10 p-4 rounded-full text-white backdrop-blur-md">✕</button>
             {!scannedFood ? (
                <div className="h-[75vh] relative flex items-center justify-center overflow-hidden">
                   <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover opacity-60" />
                   <div className="absolute w-72 h-72 border-2 border-lime-400/40 rounded-[4rem]">
                      <div className="absolute inset-x-0 top-1/2 h-0.5 bg-lime-400/60 animate-[scan_2s_infinite]"></div>
                   </div>
                </div>
             ) : (
                <div className="flex-1 bg-slate-950 p-10 flex flex-col items-center justify-center space-y-10 animate-in zoom-in">
                   <h3 className="text-white font-black text-4xl italic uppercase text-center">{scannedFood.name}</h3>
                   <div className="text-8xl font-black text-white tracking-tighter">{scannedFood.calories}</div>
                   <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest">Kilo-Calories</p>
                   <div className="grid grid-cols-3 gap-4 w-full">
                      <div className="bg-slate-900 p-6 rounded-3xl text-center border border-white/5">
                        <p className="text-[9px] font-black text-slate-500 uppercase mb-2">P</p>
                        <p className="font-black text-xl text-white">{scannedFood.macros?.p}g</p>
                      </div>
                      <div className="bg-slate-900 p-6 rounded-3xl text-center border border-white/5">
                        <p className="text-[9px] font-black text-slate-500 uppercase mb-2">C</p>
                        <p className="font-black text-xl text-white">{scannedFood.macros?.c}g</p>
                      </div>
                      <div className="bg-slate-900 p-6 rounded-3xl text-center border border-white/5">
                        <p className="text-[9px] font-black text-slate-500 uppercase mb-2">F</p>
                        <p className="font-black text-xl text-white">{scannedFood.macros?.f}g</p>
                      </div>
                   </div>
                   <button onClick={() => { setScannedFood(null); setPage(Page.Dashboard); }} className="w-full bg-lime-400 text-slate-950 font-black py-6 rounded-full uppercase tracking-widest shadow-2xl">Confirm Scan</button>
                </div>
             )}
             {!scannedFood && (
               <div className="p-10 bg-slate-950 flex justify-center pb-24">
                 <button onClick={scanMeal} className="w-24 h-24 rounded-full border-[12px] border-lime-400/20 bg-lime-400 flex items-center justify-center shadow-2xl active:scale-90 transition-transform">
                    <div className="w-10 h-10 bg-slate-950 rounded-full"></div>
                 </button>
               </div>
             )}
             <canvas ref={canvasRef} className="hidden" />
          </div>
        )}

        {/* --- Global Feature: Profile --- */}
        {page === Page.Profile && (
          <div className="p-10 space-y-12 animate-in slide-in-from-right">
             <h2 className="text-5xl font-black italic uppercase text-white tracking-tighter">Bio Matrix</h2>
             <div className="space-y-8">
               {[
                 { label: 'Physical Goal', key: 'goal', options: ['Build Muscle', 'Lose Weight', 'Maintain', 'Get Lean'] },
                 { label: 'Compliance', key: 'religion', options: ['None', 'Islam', 'Hinduism', 'Judaism', 'Christianity'] },
                 { label: 'Metabolism', key: 'dietType', options: ['Everything', 'Vegetarian', 'Vegan', 'Keto', 'Paleo'] }
               ].map(field => (
                 <div key={field.key} className="space-y-3">
                   <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block ml-2">{field.label}</label>
                   <select 
                     value={profile[field.key as keyof UserProfile]}
                     onChange={e => setProfile(p => ({...p, [field.key]: e.target.value as any}))}
                     className="w-full bg-slate-900 border-2 border-slate-800 rounded-[2rem] p-6 text-sm font-black focus:border-lime-400 outline-none text-slate-100 appearance-none shadow-xl"
                   >
                     {field.options.map(opt => <option key={opt}>{opt}</option>)}
                   </select>
                 </div>
               ))}
             </div>
             <button onClick={() => { setWeeklyPlan(null); setPage(Page.Dashboard); }} className="w-full bg-white text-slate-950 font-black py-6 rounded-full uppercase tracking-widest active:scale-95 transition-all shadow-2xl">Sync Ecosystem</button>
          </div>
        )}
      </main>

      {/* --- Overlay: Video Tutorial (Offline Aware) --- */}
      {(videoLoading || videoData) && (
        <div className="fixed inset-0 z-[300] bg-slate-950/98 backdrop-blur-3xl flex flex-col items-center justify-center p-8 animate-in fade-in">
          <button onClick={() => { setVideoLoading(false); setVideoData(null); }} className="absolute top-12 right-12 text-slate-500 text-4xl">✕</button>
          {videoLoading ? (
            <div className="text-center space-y-10">
              <div className="w-32 h-32 mx-auto relative">
                 <div className="absolute inset-0 border-[10px] border-lime-400 border-t-transparent rounded-full animate-spin"></div>
              </div>
              <p className="text-lime-400 font-black text-2xl italic uppercase animate-pulse">{LOAD_MESSAGES[loadMsgIdx]}</p>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col max-w-sm">
              <video src={videoData!.url} autoPlay loop controls playsInline className="w-full h-auto max-h-[70vh] rounded-[3.5rem] shadow-2xl border border-lime-400/20" />
              <div className="mt-8 flex flex-col space-y-4">
                 <div className="grid grid-cols-2 gap-4">
                    <button onClick={saveToOffline} className="bg-lime-400 text-slate-950 py-5 rounded-full font-black text-[10px] uppercase shadow-xl flex items-center justify-center space-x-2">
                       <span>Save Offline</span>
                       <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="3"><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                    </button>
                    <button onClick={downloadVideo} className="bg-white text-slate-950 py-5 rounded-full font-black text-[10px] uppercase shadow-xl flex items-center justify-center space-x-2">
                       <span>Export MP4</span>
                       <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="3"><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                    </button>
                 </div>
                 <button onClick={() => setVideoData(null)} className="text-slate-500 font-black text-[10px] uppercase tracking-widest text-center">Back to Protocol</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- Overlay: Coach Interface --- */}
      {assistantOpen && (
        <div className="fixed inset-0 z-[200] bg-slate-950/98 backdrop-blur-3xl flex flex-col animate-in slide-in-from-bottom duration-500">
           <div className="p-10 flex justify-between items-center border-b border-white/5">
              <div className="flex items-center space-x-4">
                 <div className="w-10 h-10 bg-lime-400 rounded-2xl flex items-center justify-center font-black text-slate-950 italic text-xl shadow-lg">G</div>
                 <h2 className="font-black italic text-2xl tracking-tighter text-lime-400 uppercase">AI Assistant</h2>
              </div>
              <button onClick={() => setAssistantOpen(false)} className="text-slate-600 text-3xl font-light hover:text-white transition-colors">✕</button>
           </div>
           <div className="flex-1 overflow-y-auto p-10 space-y-10 scrollbar-hide">
              <div className="bg-slate-900/60 p-8 rounded-[3rem] border border-slate-800">
                 <p className="text-[10px] text-slate-600 font-black uppercase mb-3 tracking-widest">Inquiry Source</p>
                 <p className="text-slate-100 font-bold text-xl leading-tight italic">{assistantQuery || "Ready to assist..."}</p>
              </div>
              <div className="space-y-5">
                 <p className="text-[10px] text-lime-400 font-black uppercase tracking-[0.4em] ml-4">Response Buffer</p>
                 <div className="bg-slate-950/60 p-10 rounded-[3.5rem] border border-lime-400/10 text-slate-300 leading-relaxed text-[15px] whitespace-pre-wrap min-h-[150px] flex items-center justify-center text-center">
                    {assistantLoading ? (
                      <div className="w-10 h-10 border-4 border-lime-400 border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <div className="w-full">{assistantResponse || "Standing by for biomechanical or nutritional queries."}</div>
                    )}
                 </div>
              </div>
           </div>
           <div className="p-10 pb-16 bg-slate-900/40 border-t border-white/5">
              <div className="relative">
                 <input 
                    type="text" value={assistantQuery} onChange={(e) => setAssistantQuery(e.target.value)}
                    placeholder="Ask about logic or diet..."
                    className="w-full bg-slate-950 border-2 border-slate-800 rounded-full py-6 px-10 outline-none focus:border-lime-400 font-bold shadow-2xl transition-all"
                 />
                 <button onClick={() => askCoach(assistantQuery)} className="absolute right-3 top-2 bottom-2 bg-lime-400 text-slate-950 px-10 rounded-full font-black text-[10px] uppercase active:scale-95 transition-transform">Send</button>
              </div>
           </div>
        </div>
      )}

      {/* Primary Navigation */}
      {page !== Page.Scanner && (
        <nav className="fixed bottom-10 left-10 right-10 bg-slate-900/60 backdrop-blur-3xl border border-white/5 rounded-[4rem] p-5 flex justify-around items-center safe-area-bottom z-[60] max-w-[calc(448px-5rem)] mx-auto shadow-2xl">
          <button onClick={() => setPage(Page.Dashboard)} className={`p-4 transition-all duration-300 ${page === Page.Dashboard ? 'text-lime-400 scale-125' : 'text-slate-600'}`}>
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          </button>
          <button onClick={() => setPage(activeModule === Module.Fitness ? Page.Weekly : Page.RoadSigns)} className={`p-4 transition-all duration-300 ${page === (activeModule === Module.Fitness ? Page.Weekly : Page.RoadSigns) ? 'text-lime-400 scale-125' : 'text-slate-600'}`}>
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          </button>
          <button 
            onClick={activeModule === Module.Fitness ? startScanner : () => setPage(Page.Quiz)} 
            className={`${activeModule === Module.Fitness ? 'bg-lime-400' : 'bg-rose-500'} text-slate-950 p-5 rounded-full -translate-y-8 border-[8px] border-slate-950 shadow-2xl active:scale-90 transition-all`}
          >
             {activeModule === Module.Fitness ? (
                <svg className="h-9 w-9" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3.5"><circle cx="12" cy="13" r="3"/><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/></svg>
             ) : (
                <svg className="h-9 w-9" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
             )}
          </button>
          <button onClick={() => setAssistantOpen(true)} className={`p-4 transition-all duration-300 ${assistantOpen ? 'text-lime-400 scale-125' : 'text-slate-600'}`}>
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </button>
        </nav>
      )}
      <style>{`
        @keyframes scan { 0%, 100% { top: 0; } 50% { top: 100%; } }
      `}</style>
    </div>
  );
}
