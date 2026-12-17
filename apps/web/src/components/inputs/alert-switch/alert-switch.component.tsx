import { Switch } from '@headlessui/react';
import { CheckIcon } from '@heroicons/react/16/solid';

import type { IAlertSwitchProps } from './alert-switch.types';

// an on/off switch for one alert setting; the label is read out, not shown
export const AlertSwitch = ({ label, checked, disabled, onChange }: IAlertSwitchProps) => (
  <Switch
    type="button"
    aria-label={label}
    checked={checked}
    disabled={disabled}
    onChange={onChange}
    className="group inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate/55 p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:opacity-50 data-checked:bg-teal"
  >
    <span className="grid size-5 place-items-center rounded-full bg-paper text-teal shadow-sm transition-transform group-data-checked:translate-x-5 motion-reduce:transition-none">
      <CheckIcon aria-hidden className="hidden size-3.5 group-data-checked:block" />
    </span>
  </Switch>
);
