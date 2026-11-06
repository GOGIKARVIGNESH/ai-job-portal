// @vitest-environment jsdom
import {StrictMode} from 'react';
import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {AccountAction} from '../src/accounts/AccountSecurity';
import {writeWithCsrf} from '../src/auth-api';
vi.mock('../src/auth-api',()=>({writeWithCsrf:vi.fn(),readData:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();history.replaceState(null,'','/');});
it('retains fragment through StrictMode and removes it from visible URL',async()=>{const token='a'.repeat(64);history.replaceState(null,'','/verify-email#token='+token);vi.mocked(writeWithCsrf).mockResolvedValue(undefined);render(<StrictMode><AccountAction mode="verify"/></StrictMode>);expect(location.hash).toBe('');fireEvent.click(screen.getByRole('button',{name:'Confirm email verification'}));await waitFor(()=>expect(writeWithCsrf).toHaveBeenCalledWith('auth/email-verifications','POST',{token}));expect(await screen.findByText(/Email verified. Return/)).toBeTruthy();});
it('does not submit missing reset token',()=>{render(<AccountAction mode="reset"/>);expect(screen.getByRole('alert').textContent).toMatch(/missing or invalid/);expect(writeWithCsrf).not.toHaveBeenCalled();});
it('surfaces expired token without claiming success',async()=>{history.replaceState(null,'','/verify-email#token='+'b'.repeat(64));vi.mocked(writeWithCsrf).mockRejectedValue(new Error('This link has expired'));render(<AccountAction mode="verify"/>);fireEvent.click(screen.getByRole('button',{name:'Confirm email verification'}));expect((await screen.findByRole('alert')).textContent).toBe('This link has expired');});
