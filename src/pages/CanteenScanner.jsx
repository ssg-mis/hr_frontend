import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, CheckCircle, Utensils, RefreshCw, User, AlertTriangle, LogOut } from 'lucide-react';
import useAuthStore from '../store/authStore';
import { Html5Qrcode } from 'html5-qrcode';
import { api } from '../lib/api';
import toast from 'react-hot-toast';

const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// Current minute of the day in India (matches the server, whatever the phone's timezone)
const istMinutesNow = () => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  return get('hour') * 60 + get('minute');
};

const formatTime = (t) => {
  if (!t) return '';
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`;
};

const timedMeals = (meals) => meals.filter((m) => m.startTime && m.endTime);

const findActiveMeal = (meals, nowMin) =>
  timedMeals(meals).find((m) => toMinutes(m.startTime) <= nowMin && nowMin <= toMinutes(m.endTime)) || null;

// Next meal to open today, or tomorrow's first meal after the last one closes
const findNextMeal = (meals, nowMin) => {
  const sorted = timedMeals(meals).sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
  return sorted.find((m) => toMinutes(m.startTime) > nowMin) || sorted[0] || null;
};

// Large profile block shown after a scan so the canteen staff can verify the person
const ProfileDetails = ({ data, tone = 'emerald' }) => {
  const rows = [
    ['Department', data.department],
    ['Designation', data.designation],
    ['Phone', data.phone],
    ['Joined', data.joiningDate ? new Date(data.joiningDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : null],
  ].filter(([, v]) => v);
  return (
    <div className="flex flex-col items-center w-full">
      <div className={`w-44 h-44 sm:w-52 sm:h-52 rounded-2xl bg-slate-800 border-4 ${tone === 'amber' ? 'border-amber-400/60' : 'border-emerald-400/60'} flex items-center justify-center overflow-hidden shadow-2xl`}>
        {data.candidatePhoto ? (
          <img src={data.candidatePhoto} alt={data.employeeName} className="w-full h-full object-cover" />
        ) : (
          <User size={80} className="text-slate-500" />
        )}
      </div>
      <h4 className="font-extrabold text-xl text-white mt-3 text-center leading-tight">{data.employeeName}</h4>
      <p className="text-sm text-indigo-300 uppercase tracking-wider font-bold mt-0.5">{data.employeeCode}</p>
      {rows.length > 0 && (
        <div className="w-full max-w-[300px] mt-3 bg-slate-800/70 border border-slate-700 rounded-xl px-3 py-2 text-xs space-y-1">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <span className="text-slate-400">{k}</span>
              <span className="font-semibold text-white text-right">{v}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const CanteenScanner = () => {
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);
  const [meals, setMeals] = useState([]);
  const [nowMin, setNowMin] = useState(istMinutesNow);
  const [loading, setLoading] = useState(true);
  const [cameraActive, setCameraActive] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Success result popup state
  const [scanResult, setScanResult] = useState(null);
  const [duplicateScan, setDuplicateScan] = useState(null); // same meal already served today
  const [closedScan, setClosedScan] = useState(null); // scanned outside every meal window
  const [recentScans, setRecentScans] = useState([]);
  
  const qrCodeReaderRef = useRef(null);
  const scannerContainerId = "qr-reader-container";

  // Meal is picked automatically from the canteen timings; re-checked every 15s
  useEffect(() => {
    const timer = setInterval(() => setNowMin(istMinutesNow()), 15000);
    return () => clearInterval(timer);
  }, []);
  const activeMeal = findActiveMeal(meals, nowMin);
  const nextMeal = activeMeal ? null : findNextMeal(meals, nowMin);
  const selectedMealId = activeMeal ? String(activeMeal.id) : "";

  // Load meals
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        setLoading(true);
        const mealsRes = await api.get("/canteen/meals");
        setMeals(mealsRes.data || []);
      } catch (err) {
        console.error(err);
        toast.error("Failed to load initial canteen details");
      } finally {
        setLoading(false);
      }
    };
    loadInitialData();
  }, []);

  // Audio beep synthesis using Web Audio API
  const playBeepSound = (frequency = 900, duration = 0.15) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
      
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (e) {
      console.warn("Beep audio play failed", e);
    }
  };

  // Vibrate phone
  const triggerHaptic = () => {
    if (navigator.vibrate) {
      navigator.vibrate(200);
    }
  };

  // Submit scan to backend
  const handleScanLogged = async (empCode) => {
    setIsSubmitting(true);
    try {
      // Server decides the meal from its own clock
      const res = await api.post("/canteen/scan", { employeeCode: empCode });
      
      if (res.success && res.data) {
        const loggedData = res.data;
        
        // Play beep and vibrate
        playBeepSound(950, 0.18);
        triggerHaptic();
        
        // Show overlay popup
        setScanResult(loggedData);
        
        // Add to recent scans list
        setRecentScans(prev => [loggedData, ...prev.slice(0, 4)]);
      }
    } catch (err) {
      playBeepSound(300, 0.4); // lower error beep
      if (err.status === 409 && err.body?.code === "ALREADY_SERVED") {
        // Show a clear popup instead of a small toast; the camera restarts when it is dismissed
        setDuplicateScan(err.body.data || { message: err.message });
        return;
      }
      if (err.body?.code === "NO_ACTIVE_MEAL") {
        // Nothing charged; popup explains it and the camera restarts when it is dismissed
        setNowMin(istMinutesNow());
        setClosedScan(err.body.data || {});
        return;
      }
      // One toast only, and wait before scanning again so the same QR in view doesn't loop
      toast.error(err.message || "Failed to log canteen meal", { id: "canteen-scan-error" });
      setTimeout(() => startCamera(), 3000);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Start Camera QR Code Scanner
  const startCamera = async () => {
    if (cameraActive) return;
    setCameraActive(true);
    
    setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode(scannerContainerId);
        qrCodeReaderRef.current = html5QrCode;

        const config = { fps: 10, qrbox: { width: 250, height: 250 } };
        
        await html5QrCode.start(
          { facingMode: "environment" },
          config,
          (decodedText) => {
            // Stop scanner temporarily to prevent duplicate logs while processing
            stopCamera();
            // Process the scanned text (expecting employeeCode)
            handleScanLogged(decodedText.trim());
          },
          (errorMessage) => {
            // Silence debug scan errors
          }
        );
      } catch (err) {
        console.error("Camera scanner start failed:", err);
        toast.error("Failed to start device camera. Please check permissions.");
        setCameraActive(false);
      }
    }, 100);
  };

  const stopCamera = async () => {
    if (qrCodeReaderRef.current && qrCodeReaderRef.current.isScanning) {
      try {
        await qrCodeReaderRef.current.stop();
      } catch (e) {
        console.error("Error stopping scanner:", e);
      }
    }
    setCameraActive(false);
  };

  // Canteen managers usually only have this page (no sidebar), so logout lives in the header
  const handleLogout = async () => {
    await stopCamera();
    logout();
    navigate("/login", { replace: true });
  };

  // Camera stays on all day; the server decides the meal at scan time
  useEffect(() => {
    startCamera();
    return () => {
      stopCamera();
    };
  }, []);

  // Restart camera after dismissing scan popup
  const dismissResultPopup = () => {
    setScanResult(null);
    setDuplicateScan(null);
    setClosedScan(null);
    startCamera();
  };

  // Auto dismiss popup after 2.5 seconds
  useEffect(() => {
    if (scanResult || duplicateScan || closedScan) {
      const timer = setTimeout(() => {
        dismissResultPopup();
      }, duplicateScan || closedScan ? 5000 : 4500);
      return () => clearTimeout(timer);
    }
  }, [scanResult, duplicateScan, closedScan]);

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col font-sans select-none relative overflow-hidden">
      {/* Visual background accents */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500 rounded-full blur-[140px] opacity-10 pointer-events-none"></div>
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-indigo-600 rounded-full blur-[140px] opacity-10 pointer-events-none"></div>

      {/* Header */}
      <header className="bg-slate-800/80 backdrop-blur-md border-b border-slate-700 px-4 py-3 flex items-center justify-between z-10 shrink-0">
        <div className="flex items-center space-x-3">
          <div className="bg-indigo-600 p-2 rounded-xl text-white">
            <Utensils size={20} />
          </div>
          <div>
            <h1 className="font-bold text-base leading-tight">Canteen Scanner</h1>
            <p className="text-xs text-slate-400">Mobile Manager Portal</p>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          <button 
            onClick={() => navigate("/")}
            className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-xs font-semibold flex items-center transition-colors"
          >
            Dashboard
          </button>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 bg-red-600/90 hover:bg-red-600 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-4 flex flex-col space-y-4 z-10">
        
        {/* 1. Active meal — selected automatically by canteen timings */}
        <section className="bg-slate-800/50 rounded-2xl border border-slate-700 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
              Active Meal (Auto)
            </span>
            {!loading && (
              activeMeal ? (
                <span className="text-[11px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-full px-2.5 py-0.5">
                  Serving {activeMeal.name} until {formatTime(activeMeal.endTime)}
                </span>
              ) : (
                <span className="text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-full px-2.5 py-0.5">
                  Canteen closed{nextMeal ? ` · ${nextMeal.name} at ${formatTime(nextMeal.startTime)}` : ''}
                </span>
              )
            )}
          </div>
          {loading ? (
            <div className="h-10 flex items-center justify-center">
              <RefreshCw size={16} className="animate-spin text-slate-400 mr-2" />
              <span className="text-slate-400 text-xs">Loading meals...</span>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {meals.map((meal) => {
                const emp = Number(meal.price);
                const co = Number(meal.companyPrice || 0);
                const selected = String(meal.id) === String(selectedMealId);
                return (
                  <div
                    key={meal.id}
                    className={`text-left rounded-2xl border p-3 transition-all ${selected
                      ? 'bg-indigo-600/20 border-indigo-400 ring-2 ring-indigo-400/60'
                      : 'bg-slate-800/60 border-slate-700 opacity-60'
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-white">{meal.name}</span>
                      {selected && <CheckCircle size={16} className="text-indigo-300" />}
                    </div>
                    <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                      {meal.startTime && meal.endTime ? `${formatTime(meal.startTime)} – ${formatTime(meal.endTime)}` : 'No timing set'}
                    </p>
                    <p className="text-lg font-extrabold text-white mt-1">₹{(emp + co).toFixed(2)}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold -mt-0.5">Total price</p>
                    <div className="mt-2 pt-2 border-t border-slate-700/70 space-y-0.5 text-[11px] sm:text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="text-emerald-300">Company pays</span>
                        <span className="font-bold text-emerald-400">₹{co.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-indigo-300">Employee pays</span>
                        <span className="font-bold text-indigo-200">₹{emp.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {!loading && meals.length > 0 && (
            <p className="text-[11px] text-slate-400 mt-2">The meal is picked automatically from the canteen timings. Only the employee's share is deducted from salary.</p>
          )}
        </section>

        {/* 2. Primary Camera Scanner Window */}
        <section className="flex-1 min-h-[280px] bg-slate-950 rounded-3xl border border-slate-800 flex flex-col overflow-hidden relative shadow-inner">
          <div className="flex-1 flex flex-col items-center justify-center p-6 relative">
            
            {/* QR Scanner Frame & Viewport */}
            <div className="relative w-full max-w-[260px] aspect-square rounded-2xl border border-slate-700 overflow-hidden bg-slate-900 flex items-center justify-center shadow-lg">
              
              {/* HTML5 QR viewport target */}
              <div id={scannerContainerId} className="w-full h-full object-cover"></div>
              
              {/* Scanning overlay guidelines */}
              {cameraActive && (
                <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4">
                  {/* Corner Borders */}
                  <div className="flex justify-between">
                    <div className="w-6 h-6 border-t-4 border-l-4 border-indigo-500 rounded-tl-md"></div>
                    <div className="w-6 h-6 border-t-4 border-r-4 border-indigo-500 rounded-tr-md"></div>
                  </div>
                  {/* Laser scan line */}
                  <div className="w-full h-0.5 bg-indigo-500/80 blur-[1px] animate-pulse relative" style={{ animation: "scanLine 2.5s infinite linear" }}>
                    <div className="absolute inset-0 bg-indigo-400 shadow-[0_0_15px_#6366f1]"></div>
                  </div>
                  <div className="flex justify-between">
                    <div className="w-6 h-6 border-b-4 border-l-4 border-indigo-500 rounded-bl-md"></div>
                    <div className="w-6 h-6 border-b-4 border-r-4 border-indigo-500 rounded-br-md"></div>
                  </div>
                </div>
              )}
              
              {!cameraActive && (
                <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-4 text-center">
                  <Camera size={36} className="text-slate-600 mb-2 animate-bounce" />
                  <span className="text-xs text-slate-400">Camera offline</span>
                  <button
                    onClick={startCamera}
                    className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs font-bold transition-all shadow-md"
                  >
                    Start Camera
                  </button>
                </div>
              )}
            </div>

            {cameraActive && (
              <button
                onClick={stopCamera}
                className="mt-4 px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs text-slate-300 font-semibold border border-slate-700 transition-colors"
              >
                Turn Off Camera
              </button>
            )}
            
          </div>

          {/* Overlay Pop-up Notification (Success Scan Screen) */}
          {closedScan && (
            <div className="fixed inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center animate-fade-in z-50 overflow-y-auto">
              <div className="w-16 h-16 bg-amber-500/10 border-2 border-amber-500/30 text-amber-400 rounded-full flex items-center justify-center mb-4 animate-scale-up">
                <Utensils size={30} />
              </div>
              <h3 className="text-lg font-bold text-amber-400">Canteen Closed</h3>
              <p className="text-xs text-slate-400 mt-1">No meal is served at this time · Not charged</p>
              {closedScan.employeeName && <div className="mt-4 w-full"><ProfileDetails data={closedScan} tone="amber" /></div>}
              {nextMeal && (
                <p className="text-xs text-slate-300 mt-4">
                  Next: <span className="font-bold text-white">{nextMeal.name}</span> at {formatTime(nextMeal.startTime)}
                </p>
              )}
              <button
                onClick={dismissResultPopup}
                className="mt-5 px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-xs font-semibold rounded-xl border border-slate-700 transition-colors cursor-pointer"
              >
                Scan Next
              </button>
            </div>
          )}

          {duplicateScan && (
            <div className="fixed inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center animate-fade-in z-50 overflow-y-auto">
              <div className="w-16 h-16 bg-amber-500/10 border-2 border-amber-500/30 text-amber-400 rounded-full flex items-center justify-center mb-4 animate-scale-up">
                <AlertTriangle size={32} />
              </div>
              <h3 className="text-lg font-bold text-amber-400">Already Served Today</h3>
              <p className="text-xs text-slate-400 mt-1">Not logged again · No extra charge</p>
              <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 my-4 w-full max-w-[330px] text-left text-xs space-y-1.5">
                <div className="mb-3"><ProfileDetails data={duplicateScan} tone="amber" /></div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Meal:</span>
                  <span className="font-bold text-white">{duplicateScan.mealName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Already had at:</span>
                  <span className="font-bold text-amber-300">{duplicateScan.servedTime}</span>
                </div>
              </div>
              <button
                onClick={dismissResultPopup}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-xs font-semibold rounded-xl border border-slate-700 transition-colors cursor-pointer"
              >
                Scan Next
              </button>
            </div>
          )}

          {scanResult && (
            <div className="fixed inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center animate-fade-in z-50 overflow-y-auto">
              <div className="w-16 h-16 bg-emerald-500/10 border-2 border-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mb-4 animate-scale-up">
                <CheckCircle size={32} />
              </div>
              
              <h3 className="text-lg font-bold text-emerald-400">Meal Logged!</h3>
              <p className="text-xs text-slate-400 mt-1">Canteen record created</p>

              {/* Employee ID Card Layout */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 my-5 w-full max-w-[330px] shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500 to-indigo-500"></div>
                <ProfileDetails data={scanResult} />
                
                <div className="mt-3 border-t border-slate-800/80 pt-3 flex justify-between items-center text-xs">
                  <span className="text-slate-400">Meal Served:</span>
                  <span className="font-bold text-slate-200">{scanResult.mealName}</span>
                </div>
                <div className="mt-1 flex justify-between items-center text-xs">
                  <span className="text-slate-400">Total Price:</span>
                  <span className="font-bold text-white">₹{(Number(scanResult.price) + Number(scanResult.companyPrice || 0)).toFixed(2)}</span>
                </div>
                <div className="mt-1 flex justify-between items-center text-xs">
                  <span className="text-slate-400">Company Pays:</span>
                  <span className="font-bold text-emerald-400">₹{Number(scanResult.companyPrice || 0).toFixed(2)}</span>
                </div>
                <div className="mt-1 flex justify-between items-center text-xs">
                  <span className="text-slate-400">Employee Pays (salary deduction):</span>
                  <span className="font-bold text-indigo-300">₹{Number(scanResult.price).toFixed(2)}</span>
                </div>
              </div>

              <button
                onClick={dismissResultPopup}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-xs font-semibold rounded-xl border border-slate-700 transition-colors cursor-pointer"
              >
                Scan Next Meal
              </button>
            </div>
          )}
        </section>

        {/* 3. Session Scan History (Last 5 scans) */}
        <section className="bg-slate-800/40 rounded-2xl border border-slate-700 p-4 shrink-0">
          <h2 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5">
            Recent Scans (Current Session)
          </h2>
          {recentScans.length === 0 ? (
            <div className="text-center py-4 text-xs text-slate-500">
              No scans recorded in this session.
            </div>
          ) : (
            <div className="space-y-2">
              {recentScans.map((log) => (
                <div
                  key={log.id}
                  className="bg-slate-800/60 rounded-xl border border-slate-800 px-3 py-2.5 flex justify-between items-center text-xs"
                >
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                      {log.candidatePhoto ? (
                        <img src={log.candidatePhoto} alt="Emp" className="w-full h-full object-cover" />
                      ) : (
                        <User size={14} className="text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate max-w-[120px]">{log.employeeName}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{log.employeeCode} &bull; {log.mealName}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-indigo-300">Emp ₹{Number(log.price).toFixed(2)}</p>
                    <p className="text-[10px] text-emerald-400 font-semibold">Co ₹{Number(log.companyPrice || 0).toFixed(2)}</p>
                    <p className="text-[9px] text-slate-500 mt-0.5">
                      {new Date(log.servedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Inline styles for scanning laser animation */}
      <style>{`
        @keyframes scanLine {
          0% { transform: translateY(0); }
          50% { transform: translateY(226px); }
          100% { transform: translateY(0); }
        }
        .animate-fade-in {
          animation: fadeIn 0.2s ease-out forwards;
        }
        .animate-scale-up {
          animation: scaleUp 0.25s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes scaleUp {
          from { transform: scale(0.85); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
};

export default CanteenScanner;
