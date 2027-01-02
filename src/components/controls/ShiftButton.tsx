import React from 'react';
import { Clock } from 'lucide-react';
import { ControlService } from '../../services/api';
import { Shift } from '../../types/controls';
import { clock, plain } from './ui';

/** Start or end of a working day for store and production staff. */
export const ShiftButton: React.FC<{ shift: Shift | null; act: (fn: () => Promise<any>, done: string) => void }> = ({ shift, act }) => shift
  ? <button type="button" onClick={() => window.confirm('End your shift now?') && act(ControlService.endShift, 'Your shift has ended. Goodbye!')} className={plain}><Clock className="w-4 h-4" /> End my shift (since {clock(shift.startedAt)})</button>
  : <button type="button" onClick={() => act(() => ControlService.startShift({}), 'Your shift has started.')} className={plain}><Clock className="w-4 h-4" /> Start my shift</button>;
