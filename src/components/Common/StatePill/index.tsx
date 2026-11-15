import {
  requestStateClass,
  requestStateMessages,
  type RequestState,
} from '@app/utils/requestState';

interface StatePillProps {
  state: RequestState;
  progress?: number;
}

// The small status label on a poster, plus a thin progress bar while the
// movie is downloading. Render inside a `relative` poster box.
const StatePill = ({ state, progress }: StatePillProps) => (
  <>
    <span
      className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-semibold ${requestStateClass[state]}`}
    >
      {requestStateMessages[state]}
      {progress !== undefined && ` · ${progress}%`}
    </span>
    {progress !== undefined && (
      <div className="absolute inset-x-0 bottom-0 h-1 bg-gray-900/60">
        <div
          className="h-full bg-orange-400 transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
    )}
  </>
);

export default StatePill;
