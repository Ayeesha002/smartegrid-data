export interface BackendPreferences {
  aiHorizonHours: number;
  technicalDetails: boolean;
}

export const DEFAULT_BACKEND_PREFERENCES: BackendPreferences = {
  aiHorizonHours: 168,
  technicalDetails: false,
};
