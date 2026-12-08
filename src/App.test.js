import { act, fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';
import { englishVideoFiles } from './playback';
beforeEach(() => {
  localStorage.clear();
  let language = 'fi';
  window.AuraCareLanguage = { get: () => language, set: value => { language = value; document.documentElement.lang = value; window.dispatchEvent(new Event('auracare-language')); } };
  window.Audio = jest.fn();
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
const switchEnglish = () => fireEvent.click(screen.getByRole('button', { name: 'English' }));
async function start(name) { await act(async () => fireEvent.click(screen.getByRole('button', { name, exact: true }))); }
const sosButton = language => screen.getByRole('button', { name: language === 'en' ? 'HELP SOS' : 'APUA SOS' });

test.each([
  ['fi', 'Demohälytys', 'Todellista hälytystä ei lähetetty.', 'Palaa valmiustilaan'],
  ['en', 'Demo alert', 'No real alert was sent.', 'Return to standby'],
])('SOS is the %s default and simulates a dismissible alert', (language, title, message, dismiss) => {
  render(<App />);
  if (language === 'en') switchEnglish();
  fireEvent.click(sosButton(language));
  expect(screen.getByRole('heading', { name: title })).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent(message);
  fireEvent.click(screen.getByRole('button', { name: dismiss }));
  expect(sosButton(language)).toBeVisible();
});
test('restores three panels and translates the dashboard, settings and dynamic summary', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Miksi AuraCare?' })).toBeInTheDocument();
  switchEnglish();
  expect(screen.getByRole('heading', { name: 'Why AuraCare?' })).toBeInTheDocument();
  fireEvent.click(screen.getByText('Open control panel ›'));
  const dialog = screen.getByRole('dialog', { name: 'Control panel' });
  fireEvent.change(within(dialog).getByLabelText('Morning'), { target: { value: '09:30' } });
  fireEvent.change(within(dialog).getByPlaceholderText('New name…'), { target: { value: 'Mary' } });
  fireEvent.click(within(dialog).getByText('Add', { exact: true }));
  fireEvent.click(within(dialog).getByText('Save', { exact: true }));
  expect(JSON.parse(localStorage.getItem('auracare.settings')).contacts).toContain('Mary');
  expect(screen.getByText(/Medication: 09:30 and 20:00/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Suomi' }));
  expect(screen.getByText(/Lääkkeet: 09:30 ja 20:00/)).toBeInTheDocument();
});
test('Finnish video keeps original audio and returns to ready when it ends', async () => {
  const { container } = render(<App />);
  await start('Lääkemuistutus');
  const video = container.querySelector('video');
  expect(video.muted).toBe(false);
  expect(video.src).toMatch(/Laakemuistutus.mp4$/);
  expect(window.Audio).not.toHaveBeenCalled();
  fireEvent.ended(video);
  expect(sosButton('fi')).toBeVisible();
});
test('video rejection reports an error and unlocks retry', async () => {
  HTMLMediaElement.prototype.play.mockRejectedValueOnce(new Error('blocked'));
  render(<App />); switchEnglish(); await start('Hydration reminder');
  expect(screen.getByRole('alert')).toHaveTextContent('The video could not be played');
  expect(screen.getByRole('button', { name: 'Hydration reminder', exact: true })).toBeEnabled();
});
test.each([['live', 'Conversation'], ['meds', 'Medication reminder'], ['drink', 'Hydration reminder']])('English %s uses one continuous video with own sound and no loading poster', async (kind, name) => {
  const { container } = render(<App />); switchEnglish(); await start(name);
  const video = container.querySelector('video');
  expect(video.src).toMatch('/media/' + englishVideoFiles[kind]);
  expect(video.muted).toBe(false);
  expect(video.loop).toBe(false);
  expect(video.hasAttribute('poster')).toBe(false);
  expect(window.Audio).not.toHaveBeenCalled();
  fireEvent.ended(video);
  expect(screen.getByRole('status')).toHaveTextContent('Ready');
  expect(video.hasAttribute('src')).toBe(false);
  expect(video).not.toBeVisible();
  expect(sosButton('en')).toBeVisible();
});
test.each(['Conversation', 'Medication reminder', 'Hydration reminder'])('Stop and language switch halt uploaded English %s video sequence', async name => {
  const { container } = render(<App />); switchEnglish(); await start(name);
  const video = container.querySelector('video');
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  fireEvent.ended(video);
  expect(video.hasAttribute('src')).toBe(false);
  expect(sosButton('en')).toBeVisible();
  await start(name);
  fireEvent.click(screen.getByRole('button', { name: 'Suomi' }));
  fireEvent.ended(video);
  expect(video.hasAttribute('src')).toBe(false);
  expect(sosButton('fi')).toBeVisible();
});

test.each(['Conversation', 'Medication reminder', 'Hydration reminder'])('a failed %s video stops playback and allows retry', async name => {
  const { container } = render(<App />); switchEnglish(); await start(name);
  const video = container.querySelector('video');
  fireEvent.error(video);
  expect(screen.getByRole('alert')).toHaveTextContent('The video could not be played');
  expect(video.hasAttribute('src')).toBe(false);
  expect(screen.getByRole('button', { name, exact: true })).toBeEnabled();
});

test.each([['fi', 'Keskustelu'], ['fi', 'Lääkemuistutus'], ['fi', 'Juomamuistutus'], ['en', 'Conversation'], ['en', 'Medication reminder'], ['en', 'Hydration reminder']])('no captions are rendered during %s %s playback', async (language, name) => {
  const { container } = render(<App />);
  if (language === 'en') switchEnglish();
  await start(name);
  expect(container.querySelector('.speech-caption')).toBeNull();
  expect(container.querySelector('track')).toBeNull();
  expect(container.textContent).not.toMatch(/Hello Hilma|Thank you, Timo/);
  expect(screen.queryByRole('button', { name: /SOS/ })).not.toBeInTheDocument();
  fireEvent.ended(container.querySelector('video'));
  expect(sosButton(language)).toBeVisible();
  await start(name);
  fireEvent.click(screen.getByRole('button', { name: language === 'fi' ? 'Lopeta' : 'Stop' }));
  expect(sosButton(language)).toBeVisible();
});

test.each([
  ['fi', 'Avaa käyttöpaneeli ›', 'Testaa lääkemuistutus', 'Kuittaa muistutus'],
  ['fi', 'Avaa käyttöpaneeli ›', 'Testaa juomamuistutus', 'Kuittaa muistutus'],
  ['en', 'Open control panel ›', 'Test medication reminder', 'Acknowledge reminder'],
  ['en', 'Open control panel ›', 'Test hydration reminder', 'Acknowledge reminder'],
])('a %s settings test opens playback and acknowledgement restores SOS (%s, %s)', async (language, open, reminder, acknowledge) => {
  const { container } = render(<App />);
  if (language === 'en') switchEnglish();
  fireEvent.click(screen.getByRole('button', { name: open }));
  const morning = language === 'fi' ? 'Aamu' : 'Morning';
  fireEvent.change(screen.getByLabelText(morning), { target: { value: '09:30' } });
  await start(reminder);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const video = container.querySelector('video');
  expect(video).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: acknowledge }));
  expect(video).not.toBeVisible();
  expect(video).not.toHaveAttribute('src');
  expect(sosButton(language)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: open }));
  expect(screen.getByLabelText(morning)).toHaveValue('09:30');
  expect(localStorage.getItem('auracare.settings')).toBeNull();
});
