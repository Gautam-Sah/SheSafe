import { create } from 'zustand';

/** False if this phone refused background sharing, so it stops when SheSafe is not on screen. */
export const useFeedStore = create<{ backgroundReady: boolean }>(() => ({ backgroundReady: true }));
