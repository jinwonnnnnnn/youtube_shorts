import { create } from 'zustand';

interface UploadStore {
  isTriggering: boolean;
  setTriggering: (v: boolean) => void;
}

export const useUploadStore = create<UploadStore>((set) => ({
  isTriggering: false,
  setTriggering: (v) => set({ isTriggering: v }),
}));
