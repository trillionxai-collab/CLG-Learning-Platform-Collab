"use client";

import { useState, type FormEvent } from "react";
import { AccountRowContent, accountRowClass } from "@/components/profile/AccountRow";
import { Modal } from "@/components/ui/Modal";

type Setting = {
  icon: string;
  label: string;
  detail?: string;
  fields: Array<{ label: string; value?: string; type?: string }>;
};

/** The account rows of You. In the demo, Save only closes the window. */
export function SettingRows({ settings }: { settings: Setting[] }) {
  const [open, setOpen] = useState<Setting | null>(null);
  function save(event: FormEvent) {
    event.preventDefault();
    setOpen(null);
  }
  return (
    <>
      {settings.map((setting) => (
        <button key={setting.label} type="button" onClick={() => setOpen(setting)} className={accountRowClass}>
          <AccountRowContent icon={setting.icon} label={setting.label} detail={setting.detail} />
        </button>
      ))}
      <Modal open={open !== null} sheet title={open?.label ?? ""} onClose={() => setOpen(null)}>
        <form onSubmit={save} className="flex flex-col gap-gutter-md">
          {open?.fields.map((field) => (
            <label key={field.label} className="flex flex-col gap-1.5 text-label-lg font-medium text-on-surface">
              {field.label}
              <input
                type={field.type ?? "text"}
                defaultValue={field.value}
                className="h-11 rounded border border-outline-variant px-3 text-[16px] font-normal text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          ))}
          <div className="flex justify-end gap-gutter-sm">
            <button type="button" onClick={() => setOpen(null)} className="tap rounded-full px-gutter-md py-2.5 text-label-lg font-medium hover:bg-surface-container">
              Cancel
            </button>
            <button type="submit" className="tap rounded-full bg-primary px-5 py-2.5 text-label-lg font-medium text-on-primary">
              Save
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
