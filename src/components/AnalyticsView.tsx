import React from 'react';
import type { PipelineAnalytics } from '../lib/analytics';

interface AnalyticsViewProps {
  analytics: PipelineAnalytics;
  isDemoMode: boolean;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  analytics,
  isDemoMode,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Career Analytics
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          {isDemoMode
            ? 'Analytics computed from the fictional Demonstration Mode dataset.'
            : 'Evidence-based pipeline performance grounded strictly in your tracked applications.'}
        </p>
      </div>

      {/* Sample Size Transparency Notice */}
      <div
        className={`rounded-xl border px-4 py-3 text-xs ${
          analytics.sampleSufficiency.isSufficientForTrends
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-amber-50 border-amber-200 text-amber-950'
        }`}
      >
        <span className="font-semibold">Statistical Confidence Notice: </span>
        {analytics.sampleSufficiency.message}
      </div>

      {/* Top Rates */}
      <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Application Volume</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {analytics.appliedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Out of {analytics.totalDiscovered} discovered
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Interview Conversion</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {analytics.interviewConversionRate}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {analytics.interviewCount} interviews / offers
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Rejection Rate</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {analytics.rejectionRate}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {analytics.rejectionCount} rejected
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Employer Response Rate</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
            {analytics.employerResponseRate}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {analytics.avgResponseDays !== null
              ? `Avg ${analytics.avgResponseDays}d response (${analytics.responseSampleSize} timed)`
              : 'No timed responses yet'}
          </div>
        </div>
      </section>

      {/* Arrangement & Resume Version Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Performance by Work Arrangement
          </h3>
          {analytics.byArrangement.length === 0 ? (
            <p className="text-xs text-slate-500">Submit applications to compare work arrangements.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Arrangement</th>
                  <th className="py-2 text-right">Applied</th>
                  <th className="py-2 text-right">Interviews</th>
                  <th className="py-2 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.byArrangement.map((row) => (
                  <tr key={row.label}>
                    <td className="py-2.5 font-medium text-slate-900">{row.label}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.total}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.interviews}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                      {row.rate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Performance by Resume Version
          </h3>
          {analytics.byResumeVersion.length === 0 ? (
            <p className="text-xs text-slate-500">No applications attributed to resume versions yet.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Resume Version</th>
                  <th className="py-2 text-right">Applied</th>
                  <th className="py-2 text-right">Interviews</th>
                  <th className="py-2 text-right">Rejections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.byResumeVersion.map((row) => (
                  <tr key={row.version}>
                    <td className="py-2.5 font-medium text-slate-900">{row.version}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.applied}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      {row.interviews}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                      {row.rejections}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {/* Career Search Profile Performance & Frequently Requested Skills */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Performance by Search Profile
          </h3>
          {analytics.bySearchProfile.length === 0 ? (
            <p className="text-xs text-slate-500">No search profile runs recorded yet.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Search Profile</th>
                  <th className="py-2 text-right">Found</th>
                  <th className="py-2 text-right">Qualified</th>
                  <th className="py-2 text-right">Applied</th>
                  <th className="py-2 text-right">Interviews</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.bySearchProfile.map((row) => (
                  <tr key={row.profileName}>
                    <td className="py-2.5 font-medium text-slate-900">{row.profileName}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.total}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.qualified}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.applied}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      {row.interviews}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Frequently Requested Skills Across Target Roles
          </h3>
          {analytics.frequentlyRequestedSkills.length === 0 ? (
            <p className="text-xs text-slate-500">
              Add or discover job postings to surface recurring skills and requirements.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 text-xs">
              {analytics.frequentlyRequestedSkills.map((item) => (
                <li key={item.skill} className="py-2 flex items-center justify-between gap-4">
                  <span className="text-slate-800 truncate">{item.skill}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                    {item.count}x
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Discovery Source Effectiveness & Qualification Barriers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Job Discovery Source Effectiveness
          </h3>
          {analytics.bySource.length === 0 ? (
            <p className="text-xs text-slate-500">No discovery sources recorded yet.</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Source</th>
                  <th className="py-2 text-right">Discovered</th>
                  <th className="py-2 text-right">Qualified</th>
                  <th className="py-2 text-right">Interviews</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {analytics.bySource.map((row) => (
                  <tr key={row.source}>
                    <td className="py-2.5 font-medium text-slate-900">{row.source}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.total}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{row.qualified}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                      {row.interviews}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Qualification Barriers &amp; Disclosed Compensation
          </h3>

          <div className="space-y-2 text-xs">
            <div className="font-semibold text-slate-700">Recurring Gaps / Conflicts</div>
            {analytics.topBarriers.length === 0 ? (
              <p className="text-slate-500">No recurring barriers logged yet.</p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {analytics.topBarriers.map((b) => (
                  <li key={b.barrier} className="py-2 flex items-center justify-between gap-4">
                    <span className="text-slate-700">{b.barrier}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {b.count}x
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-slate-500">Disclosed / Undisclosed</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {analytics.compensationStats.disclosedCount} /{' '}
                {analytics.compensationStats.undisclosedCount}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Range Observed</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {analytics.compensationStats.minDisclosed !== null
                  ? `$${Math.round(analytics.compensationStats.minDisclosed / 1000)}k–$${Math.round((analytics.compensationStats.maxDisclosed || 0) / 1000)}k`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Median Midpoint</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                {analytics.compensationStats.medianMidpoint !== null
                  ? `$${analytics.compensationStats.medianMidpoint.toLocaleString()}`
                  : '—'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Factual Observation vs Hypothesis Disclosure */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 space-y-1.5">
        <h3 className="font-display text-sm font-semibold text-slate-900">
          Analytical Integrity: Observed Data vs. Hypotheses
        </h3>
        <p>
          All conversion counts, response times, salary midpoints, and skill frequencies reflect exclusively your recorded applications, parsed job postings, and linked recruitment emails. ApplyAIN never guesses or fabricates employer rejection reasons unless an explicit reason appears in an analyzed recruitment email.
        </p>
      </section>
    </div>
  );
};
