import { Business, Round, RoundEntry, Settings } from './types';

export interface SeedFile {
  rounds: Round[];
  businesses: Omit<Business, 'updatedAt' | 'updatedBy'>[];
  roundEntries: Omit<RoundEntry, 'lastDoneDate'>[];
  settings?: Partial<Settings>;
}
