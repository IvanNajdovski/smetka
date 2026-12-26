import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** how many times the app came back to the front: what's read on focus is read again then too */
export const useAppResumes = (): number => {
  const [resumes, setResumes] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setResumes((n) => n + 1);
    });
    return () => subscription.remove();
  }, []);
  return resumes;
};
