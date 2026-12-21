import StatusBadge from './StatusBadge';

export default function FeedbackTimeline({ interviews = [], roundLogs = [] }) {
  if (interviews.length === 0 && roundLogs.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
        No round history recorded yet.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {interviews.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Round Evaluations
          </h4>
          {interviews.map((item) => (
            <div key={item._id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge value={item.round} />
                  <StatusBadge value={item.feedback?.verdict || item.status} />
                </div>
                <span className="text-xs text-slate-500">
                  {item.interviewerId?.fullName || 'Panel'} • Floor {item.floor}, Cabin {item.cabin}
                </span>
              </div>
              {item.feedback ? (
                <div className="mt-3 space-y-2 text-sm text-slate-700">
                  <div className="flex flex-wrap gap-3 text-xs font-medium text-slate-600">
                    <span>Tech: {item.feedback.technicalScore}/5</span>
                    <span>Communication: {item.feedback.communicationScore}/5</span>
                    <span>Problem Solving: {item.feedback.problemSolvingScore}/5</span>
                  </div>
                  <p className="text-slate-800">{item.feedback.comments}</p>
                  {item.feedback.strengths && (
                    <p className="text-xs text-emerald-700">
                      <span className="font-semibold">Strengths:</span> {item.feedback.strengths}
                    </p>
                  )}
                  {item.feedback.concerns && (
                    <p className="text-xs text-amber-700">
                      <span className="font-semibold">Concerns:</span> {item.feedback.concerns}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  {item.cancellationReason || 'Evaluation not submitted yet.'}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {roundLogs.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Event Audit Log
          </h4>
          <div className="space-y-2">
            {roundLogs.map((log) => (
              <div
                key={log._id}
                className="flex flex-col justify-between gap-1 rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-2">
                  <StatusBadge value={log.round} />
                  <span className="text-slate-700">{log.summary}</span>
                </div>
                <span className="whitespace-nowrap text-slate-400">
                  {log.actorName} • {new Date(log.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
