import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X, User, Phone, Mail, Calendar, MapPin, Heart, CreditCard, Building2, Wallet, FileText, UserCheck,
  MessageSquare, Clock, Briefcase, Users, Paperclip, PhoneCall, ClipboardCheck, Award, Send, ShieldCheck, Eye,
} from 'lucide-react';
import { jobApplicationApi } from '../features/jobApplication/jobApplication.api';
import { fmtDate, fmtDateTime } from '../lib/dateFormat';

/**
 * Full candidate details, shown on every recruitment stage (Call Tracker → Joining):
 * application form, uploaded documents, follow-up calls (with attachments), interview rounds
 * (feedback + attachments), selection, offer and document verification — whatever has happened so far.
 */

const d = (v) => (v ? fmtDate(v) : '—');
const dt = (v) => (v ? fmtDateTime(v) : '—');
const money = (v) => (v == null || v === '' ? '—' : `₹${Number(v).toLocaleString('en-IN')}`);
const txt = (v) => (v == null || v === '' ? '—' : String(v));

const DOCUMENTS = [
  ['candidatePhoto', 'Photo'],
  ['candidateResume', 'Resume'],
  ['salarySlip', 'Salary Slip'],
  ['experienceLetter', 'Experience Letter'],
  ['relievingLetter', 'Relieving Letter'],
  ['bankStatement', 'Bank Statement'],
];

const SECTIONS = [
  {
    title: 'Personal Information',
    icon: User,
    items: [
      { label: 'Date of Birth', icon: Calendar, value: (a) => d(a.candidateDob) },
      { label: 'Phone', icon: Phone, value: (a) => txt(a.candidatePhone) },
      { label: 'Email', icon: Mail, value: (a) => txt(a.candidateEmail) },
      { label: 'Marital Status', icon: Heart, value: (a) => txt(a.maritalStatus) },
      { label: 'Aadhaar No.', icon: CreditCard, value: (a) => txt(a.aadharNo) },
      { label: 'Present Address', icon: MapPin, value: (a) => txt(a.presentAddress), wide: true },
    ],
  },
  {
    title: 'Professional Information',
    icon: Building2,
    items: [
      { label: 'Previous Company', icon: Building2, value: (a) => txt(a.previousCompany) },
      { label: 'Previous Position', icon: UserCheck, value: (a) => txt(a.previousPosition) },
      { label: 'Notice Period', icon: Clock, value: (a) => txt(a.previousCompanyNoticePeriod) },
      { label: 'Experience', icon: Briefcase, value: (a) => txt(a.jobExperience) },
      { label: 'Last Salary', icon: Wallet, value: (a) => money(a.lastSalary) },
      { label: 'Last Employer Mobile', icon: Phone, value: (a) => txt(a.lastEmployerMobile) },
      { label: 'Reason for Leaving', icon: MessageSquare, value: (a) => txt(a.reasonForLeaving), wide: true },
      { label: 'Reference By', icon: Users, value: (a) => txt(a.referenceBy) },
    ],
  },
];

const SectionTitle = ({ icon: Icon, children }) => (
  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center mb-3">
    <Icon size={14} className="mr-1.5" /> {children}
  </h4>
);

const Field = ({ icon: Icon, label, value, wide }) => (
  <div className={`bg-gray-50 p-3 rounded-xl border border-gray-200 ${wide ? 'col-span-2 md:col-span-3' : ''}`}>
    <div className="flex items-center space-x-2 text-gray-400 mb-1">
      <Icon size={14} />
      <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</span>
    </div>
    <p className="text-sm font-semibold text-gray-800 break-words whitespace-pre-wrap">{value}</p>
  </div>
);

const Attachments = ({ list }) =>
  Array.isArray(list) && list.length > 0 ? (
    <div className="flex flex-wrap gap-2 mt-2">
      {list.map((a, i) => (
        <a key={`${a.url}-${i}`} href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg px-2 py-1 hover:underline">
          <Paperclip size={11} /> {a.name || 'Attachment'}
        </a>
      ))}
    </div>
  ) : null;

const CandidateDetailsModal = ({ candidate, onClose }) => {
  const [followUps, setFollowUps] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  useEffect(() => {
    if (!candidate?.applicationNumber) return;
    let alive = true;
    setLoadingHistory(true);
    Promise.all([
      jobApplicationApi.listFollowUps(candidate.applicationNumber).catch(() => []),
      jobApplicationApi.listInterviewOutcomes(candidate.applicationNumber).catch(() => []),
    ]).then(([f, i]) => {
      if (!alive) return;
      setFollowUps(Array.isArray(f) ? f : []);
      setInterviews(Array.isArray(i) ? i : []);
      setLoadingHistory(false);
    });
    return () => { alive = false; };
  }, [candidate?.applicationNumber]);

  if (!candidate) return null;
  const a = candidate;
  const checklist = a.documentChecklist && typeof a.documentChecklist === 'object' ? a.documentChecklist : null;
  const hasOffer = a.offeredDesignation || a.offeredSalary || a.offeredJoiningDate || a.offerStatus;
  const hasInterviewPlan = a.interviewDate || a.interviewMode || a.interviewRemark;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl border border-gray-100 flex flex-col max-h-[90vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex justify-between items-start gap-4 p-6 border-b border-gray-200 bg-gray-50/50">
          <div className="flex items-center gap-4 min-w-0">
            {a.candidatePhoto ? (
              <a href={a.candidatePhoto} target="_blank" rel="noreferrer" className="shrink-0">
                <img src={a.candidatePhoto} alt={a.candidateName} className="h-16 w-16 rounded-xl object-cover border border-gray-200" />
              </a>
            ) : (
              <div className="h-16 w-16 shrink-0 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-500"><User size={28} /></div>
            )}
            <div className="min-w-0">
              <span className="font-mono text-xs font-semibold text-gray-500 bg-gray-200/60 px-2.5 py-1 rounded-full">{a.applicationNumber}</span>
              <h3 className="text-xl font-bold text-gray-900 mt-2 truncate">{a.candidateName}</h3>
              <p className="text-sm text-gray-500 mt-1">
                Applied for <span className="font-semibold text-indigo-600">{a.applyingForPost || a.offeredDesignation || '—'}</span>
                {a.vacancyNumber ? ` · ${a.vacancyNumber}` : ''} · Applied on {d(a.createdAt)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {a.source && <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">{a.source}</span>}
            <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">{a.stage || '—'}</span>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-2 rounded-lg hover:bg-gray-100/50" aria-label="Close"><X size={20} /></button>
          </div>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto custom-scrollbar flex-1">
          {/* Application form */}
          {SECTIONS.map((s) => (
            <div key={s.title}>
              <SectionTitle icon={s.icon}>{s.title}</SectionTitle>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {s.items.map((it) => <Field key={it.label} icon={it.icon} label={it.label} value={it.value(a)} wide={it.wide} />)}
              </div>
            </div>
          ))}

          {/* Documents uploaded with the application */}
          <div>
            <SectionTitle icon={FileText}>Documents</SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {DOCUMENTS.map(([field, label]) => (
                <div key={field} className="flex items-center justify-between p-2.5 rounded-xl border border-gray-200 bg-white">
                  <span className="text-xs font-bold text-gray-700">{label}</span>
                  {a[field] ? (
                    <a href={a[field]} target="_blank" rel="noopener noreferrer" className="text-[11px] text-blue-600 font-semibold hover:text-blue-800 hover:underline">View</a>
                  ) : (
                    <span className="text-[11px] text-gray-400">Not uploaded</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {a.remarks && (
            <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 mb-1.5">Application Remarks</h4>
              <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{a.remarks}</p>
            </div>
          )}

          {/* Call Tracker: follow-up calls */}
          <div>
            <SectionTitle icon={PhoneCall}>Follow-up Calls {followUps.length > 0 && `(${followUps.length})`}</SectionTitle>
            {loadingHistory ? (
              <p className="text-xs text-gray-400">Loading...</p>
            ) : followUps.length === 0 ? (
              <p className="text-xs text-gray-400">No follow-up calls logged{a.nextFollowUpDate ? ` · Next follow-up ${d(a.nextFollowUpDate)}` : ''}.</p>
            ) : (
              <div className="space-y-2">
                {followUps.map((h) => (
                  <div key={h.id} className="text-sm bg-gray-50 rounded-xl p-3 border border-gray-200">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-gray-800">{h.outcome || '—'}</span>
                      <span className="text-xs text-gray-400">{dt(h.createdAt)}</span>
                    </div>
                    {h.notes && <p className="text-gray-600 mt-1 whitespace-pre-wrap">{h.notes}</p>}
                    {h.feedback && <p className="text-gray-700 mt-1 whitespace-pre-wrap"><span className="font-semibold">Feedback:</span> {h.feedback}</p>}
                    {h.nextDate && <p className="text-xs text-gray-400 mt-1">Next follow-up: {d(h.nextDate)}</p>}
                    <Attachments list={h.attachments} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Interview: scheduled + every recorded round */}
          {(hasInterviewPlan || interviews.length > 0) && (
            <div>
              <SectionTitle icon={ClipboardCheck}>Interview</SectionTitle>
              {hasInterviewPlan && (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">
                  <Field icon={Calendar} label="Interview Date" value={dt(a.interviewDate)} />
                  <Field icon={UserCheck} label="Mode" value={txt(a.interviewMode)} />
                  <Field icon={MessageSquare} label="Remark" value={txt(a.interviewRemark)} />
                </div>
              )}
              {interviews.length > 0 && (
                <div className="space-y-2">
                  {interviews.map((h) => (
                    <div key={h.id} className="text-sm bg-gray-50 rounded-xl p-3 border border-gray-200">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-gray-800">{h.result || '—'}{h.interviewMode ? ` · ${h.interviewMode}` : ''}</span>
                        <span className="text-xs text-gray-400">{dt(h.interviewDate || h.createdAt)}</span>
                      </div>
                      {h.interviewerName && <p className="text-gray-600 mt-1">Interviewer: <span className="font-semibold">{h.interviewerName}</span></p>}
                      {h.recommendation && <p className="text-gray-600 mt-1">Recommendation: <span className="font-semibold">{h.recommendation}</span></p>}
                      {h.ratings && typeof h.ratings === 'object' && Object.keys(h.ratings).length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-1">
                          {Object.entries(h.ratings).map(([k, v]) => (
                            <span key={k} className="text-xs bg-white border border-gray-200 rounded-md px-2 py-0.5 capitalize">{k}: <b>{v}/5</b></span>
                          ))}
                        </div>
                      )}
                      {h.strengths && <p className="text-gray-700 mt-1 whitespace-pre-wrap"><span className="font-semibold">Strengths:</span> {h.strengths}</p>}
                      {h.weaknesses && <p className="text-gray-700 mt-1 whitespace-pre-wrap"><span className="font-semibold">Weaknesses:</span> {h.weaknesses}</p>}
                      {h.remark && <p className="text-gray-700 mt-1 whitespace-pre-wrap"><span className="font-semibold">Remark:</span> {h.remark}</p>}
                      <Attachments list={h.attachments} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Selection */}
          {a.selectionRemark && (
            <div>
              <SectionTitle icon={Award}>Selection</SectionTitle>
              <Field icon={MessageSquare} label="Selection Remark" value={a.selectionRemark} wide />
            </div>
          )}

          {/* Offer */}
          {hasOffer && (
            <div>
              <SectionTitle icon={Send}>Offer</SectionTitle>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <Field icon={UserCheck} label="Offered Designation" value={txt(a.offeredDesignation)} />
                <Field icon={Wallet} label="Offered Salary" value={money(a.offeredSalary)} />
                <Field icon={Wallet} label="Basic / Allowance" value={`${money(a.offeredBaseSalary)} / ${money(a.offeredAllowanceSalary)}`} />
                <Field icon={Calendar} label="Joining Date" value={d(a.offeredJoiningDate)} />
                <Field icon={Clock} label="Offer Status" value={txt(a.offerStatus)} />
                {a.offerRemark && <Field icon={MessageSquare} label="Offer Remark" value={a.offerRemark} />}
              </div>
            </div>
          )}

          {/* Document verification */}
          {(checklist || a.documentsVerified || a.verificationRemark) && (
            <div>
              <SectionTitle icon={ShieldCheck}>Document Verification</SectionTitle>
              {checklist && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {Object.entries(checklist).map(([k, v]) => (
                    <span key={k} className={`text-xs font-semibold rounded-lg px-2 py-1 border ${v ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-50 text-gray-500 border-gray-200'}`}>
                      {v ? '✓' : '✗'} {k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
                    </span>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <Field icon={ShieldCheck} label="Verified" value={a.documentsVerified ? 'Yes' : 'No'} />
                {a.verificationRemark && <Field icon={MessageSquare} label="Verification Remark" value={a.verificationRemark} wide />}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end p-4 border-t border-gray-200 bg-gray-50/50">
          <button onClick={onClose} className="px-5 py-2.5 border border-gray-250 bg-white hover:bg-gray-100 text-gray-700 font-semibold rounded-xl text-sm">Close</button>
        </div>
      </div>
    </div>,
    document.body
  );
};

/** Small link shown under the candidate's name in recruitment tables. */
export const FullDetailsLink = ({ onClick }) => (
  <button type="button" onClick={onClick} className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline">
    <Eye size={11} /> Full Details
  </button>
);

export default CandidateDetailsModal;
