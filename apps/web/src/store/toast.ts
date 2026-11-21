import { create } from 'zustand';

/** One message at a time, repeating what a button just did ("Five rules copied"). */
export const useToast = create<{ message?: string; show(m: string): void; clear(): void }>((set) => ({
  show(message) {
    set({ message });
  },
  clear() {
    set({ message: undefined });
  },
}));
