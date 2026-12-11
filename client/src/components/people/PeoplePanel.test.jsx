// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import PeoplePanel from './PeoplePanel';

const user = (id, name) => ({ _id: id, name });
const members = [
  { role: 'owner', user: user('o', 'Olivia Owner') },
  { role: 'admin', user: user('a', 'Adam Admin') },
  { role: 'member', user: user('m', 'Mia Member') },
  { role: 'member', user: user('z', 'Zed Away') }
];
const setup = (over = {}) => {
  const props = {
    members, me: user('o', 'Olivia Owner'), myRole: 'owner', onlineIds: new Set(['o', 'm']),
    inHuddle: new Map([['m', { micOn: true }], ['a', { micOn: false }]]),
    settings: {}, onInvite: vi.fn(), onSetting: vi.fn(), onHostAction: vi.fn(), onMuteAll: vi.fn(), ...over
  };
  render(<PeoplePanel {...props} />);
  return props;
};
afterEach(cleanup);

describe('PeoplePanel', () => {
  it('shows the live member count and who is really online (not everyone)', () => {
    setup();
    expect(screen.getByText(/IN THIS BOARD · 4/)).toBeTruthy();
    const row = (name) => screen.getByText(name).closest('li');
    expect(within(row('Mia Member')).getByText('Online')).toBeTruthy();
    expect(within(row('Zed Away')).getByText('Offline')).toBeTruthy();
    expect(screen.getByText('(you)')).toBeTruthy();
  });

  it('marks who is in the huddle, and who is muted', () => {
    setup();
    const mia = screen.getByText('Mia Member').closest('li');
    expect(within(mia).getByText('In meeting')).toBeTruthy();
    const adam = screen.getByText('Adam Admin').closest('li');
    expect(adam.querySelector('svg[class*="text-[#f1a18a]"]')).toBeTruthy(); // muted icon
    expect(within(screen.getByText('Zed Away').closest('li')).queryByText('In meeting')).toBeNull();
  });

  it('owners get mute / stop camera / remove for people in the huddle, never for themselves or people who are not in it', () => {
    const p = setup();
    const mia = screen.getByRole('group', { name: 'Meeting controls for Mia Member' });
    fireEvent.click(within(mia).getByText('Mute'));
    expect(p.onHostAction).toHaveBeenLastCalledWith('m', 'mute', 'Mia Member');
    fireEvent.click(within(mia).getByText('Stop camera'));
    expect(p.onHostAction).toHaveBeenLastCalledWith('m', 'camera', 'Mia Member');
    fireEvent.click(within(mia).getByText('Remove'));
    expect(p.onHostAction).toHaveBeenLastCalledWith('m', 'remove', 'Mia Member');
    expect(screen.queryByRole('group', { name: /Olivia Owner/ })).toBeNull();
    expect(screen.queryByRole('group', { name: /Zed Away/ })).toBeNull();
    fireEvent.click(screen.getByText('Mute everyone'));
    expect(p.onMuteAll).toHaveBeenCalled();
  });

  it('an admin cannot act on the owner, and plain members get no controls at all', () => {
    setup({ me: user('a', 'Adam Admin'), myRole: 'admin', inHuddle: new Map([['o', {}], ['m', {}]]) });
    expect(screen.queryByRole('group', { name: /Olivia Owner/ })).toBeNull();
    expect(screen.getByRole('group', { name: /Mia Member/ })).toBeTruthy();
    cleanup();
    setup({ me: user('m', 'Mia Member'), myRole: 'member', inHuddle: new Map([['a', {}]]) });
    expect(screen.queryByText('Mute')).toBeNull();
    expect(screen.queryByText('Remove')).toBeNull();
    expect(screen.queryByText('Mute everyone')).toBeNull();
    expect(screen.queryByLabelText('Room controls')).toBeNull();
  });

  it('owners and admins see the three room switches and change them', () => {
    const p = setup({ settings: { membersCanSpeak: false } });
    const sw = (name) => screen.getByRole('switch', { name });
    expect(sw('Members can edit the board').getAttribute('aria-checked')).toBe('true');
    expect(sw('Members can use the microphone').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw('Members can edit the board'));
    expect(p.onSetting).toHaveBeenLastCalledWith('membersCanEditBoard', false);
    fireEvent.click(sw('Members can use the microphone'));
    expect(p.onSetting).toHaveBeenLastCalledWith('membersCanSpeak', true);
    fireEvent.click(sw('Members can use camera and share screen'));
    expect(p.onSetting).toHaveBeenLastCalledWith('membersCanUseCamera', false);
  });

  it('members are told what an owner has restricted, instead of seeing switches', () => {
    setup({ me: user('m', 'Mia Member'), myRole: 'member', settings: { membersCanEditBoard: false, membersCanUseCamera: false } });
    const note = screen.getByRole('note');
    expect(note.textContent).toMatch(/Only owners and admins can edit the board/);
    expect(note.textContent).toMatch(/Cameras and screen sharing are off/);
    expect(note.textContent).not.toMatch(/Microphones are off/);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('invite button opens the invite dialog', () => {
    const p = setup();
    fireEvent.click(screen.getByText('Invite someone'));
    expect(p.onInvite).toHaveBeenCalled();
  });
});
