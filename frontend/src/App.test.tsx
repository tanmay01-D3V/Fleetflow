import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { translations } from './i18n/translations';

describe('FleetFlow Frontend (FF-STQ-001 TC-U02)', () => {
  it('renders login page with quick demo role buttons', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    );
    expect(screen.getByText('FleetFlow')).toBeInTheDocument();
    expect(screen.getByText('Dispatcher (Mumbai)')).toBeInTheDocument();
  });

  it('provides complete English, Hindi, and Marathi translation keys (TC-U02)', () => {
    const enKeys = Object.keys(translations.en);
    for (const lang of ['hi', 'mr'] as const) {
      for (const k of enKeys) {
        expect(translations[lang][k]).toBeTruthy();
      }
    }
  });
});
