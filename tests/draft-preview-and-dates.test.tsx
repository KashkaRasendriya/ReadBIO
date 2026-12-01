// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlankPortfolioBundle } from '../shared/defaults';
import {
  formatDatePeriod,
  formatPeriodRange,
  MONTH_OPTIONS,
  parseDatePeriod,
  sortJobsByDate,
  validateDatePeriod,
} from '../shared/utils';
import AdminDashboard from '../src/components/admin/AdminDashboard';
import ItemEditor from '../src/components/admin/ItemEditor';
import PortfolioView from '../src/components/portfolio/PortfolioView';
import Award from '../src/components/ui/Award';
import CustomEntry from '../src/components/ui/CustomEntry';
import Education from '../src/components/ui/Education';
import { LightboxProvider } from '../src/components/ui/LightboxProvider';
import Talk from '../src/components/ui/Talk';
import WorkExperience from '../src/components/ui/WorkExperience';
import { AuthStatusProvider } from '../src/hooks/useAuthStatus';

afterEach(() => {
  document.documentElement.classList.remove('js-reveal');
  cleanup();
  vi.restoreAllMocks();
});

describe('Structured Optional Dates, Live Preview New-Item Draft & Sticky Save Bar', () => {
  it('formats and parses structured Date Start / Date End combinations cleanly and validates edge cases', () => {
    expect(MONTH_OPTIONS).toEqual([
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ]);

    // Full date range
    expect(
      formatDatePeriod({
        start: { day: '12', month: 'Jan', year: '2025' },
        end: { day: '20', month: 'Dec', year: '2025' },
        isPresent: false,
      }).combined
    ).toBe('12 Jan 2025 - 20 Dec 2025');

    // Month + Year without day
    expect(
      formatDatePeriod({
        start: { day: '', month: 'Jan', year: '2025' },
        end: { day: '', month: 'Dec', year: '2025' },
        isPresent: false,
      }).combined
    ).toBe('Jan 2025 - Dec 2025');

    // Month + Year with Present
    expect(
      formatDatePeriod({
        start: { day: '', month: 'Jan', year: '2025' },
        end: { day: '20', month: 'Dec', year: '2025' },
        isPresent: true,
      }).combined
    ).toBe('Jan 2025 - Present');

    // Year only range & single year
    expect(
      formatDatePeriod({
        start: { day: '', month: '', year: '2024' },
        end: { day: '', month: '', year: '2025' },
        isPresent: false,
      }).combined
    ).toBe('2024 - 2025');

    expect(
      formatDatePeriod({
        start: { day: '', month: '', year: '2025' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).combined
    ).toBe('2025');

    // Completely empty -> empty string (no dangling separator)
    expect(
      formatDatePeriod({
        start: { day: '', month: '', year: '' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).combined
    ).toBe('');

    // Parsing saved formats back to structured state
    expect(parseDatePeriod('12 Jan 2025 - 20 Dec 2025')).toEqual({
      start: { day: '12', month: 'Jan', year: '2025' },
      end: { day: '20', month: 'Dec', year: '2025' },
      isPresent: false,
    });
    expect(parseDatePeriod('Jan 2025', 'Present')).toEqual({
      start: { day: '', month: 'Jan', year: '2025' },
      end: { day: '', month: '', year: '' },
      isPresent: true,
    });
    expect(parseDatePeriod('2025-01-12')).toEqual({
      start: { day: '12', month: 'Jan', year: '2025' },
      end: { day: '', month: '', year: '' },
      isPresent: false,
    });

    // Validation rules: Year required when Month or Date filled
    expect(
      validateDatePeriod({
        start: { day: '', month: 'Jan', year: '' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).startError
    ).toMatch(/year is required/i);

    expect(
      validateDatePeriod({
        start: { day: '15', month: '', year: '' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).startError
    ).toMatch(/year is required/i);

    // Day bounds (1..31) & calendar check
    expect(
      validateDatePeriod({
        start: { day: '0', month: 'Jan', year: '2025' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).startError
    ).toMatch(/between 1 and 31/i);

    expect(
      validateDatePeriod({
        start: { day: '32', month: 'Jan', year: '2025' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).startError
    ).toMatch(/between 1 and 31/i);

    expect(
      validateDatePeriod({
        start: { day: '30', month: 'Feb', year: '2025' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).startError
    ).toMatch(/only has 28 days/i);

    // Day without Month is rejected and not formatted into broken "12 2025"
    expect(
      validateDatePeriod({
        start: { day: '12', month: '', year: '2025' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).startError
    ).toMatch(/month is required/i);
    expect(
      formatDatePeriod({
        start: { day: '12', month: '', year: '2025' },
        end: { day: '', month: '', year: '' },
        isPresent: false,
      }).combined
    ).toBe('2025');

    // Chronological order: Date End cannot precede Date Start
    expect(
      validateDatePeriod({
        start: { day: '', month: 'Dec', year: '2025' },
        end: { day: '', month: 'Jan', year: '2024' },
        isPresent: false,
      }).rangeError
    ).toMatch(/earlier than date start/i);

    expect(
      validateDatePeriod({
        start: { day: '20', month: 'Jan', year: '2025' },
        end: { day: '12', month: 'Jan', year: '2025' },
        isPresent: false,
      }).firstError
    ).toMatch(/earlier than date start/i);

    // Same year with partial end precision is valid
    expect(
      validateDatePeriod({
        start: { day: '', month: 'Jan', year: '2025' },
        end: { day: '', month: '', year: '2025' },
        isPresent: false,
      }).firstError
    ).toBeNull();

    // Leap year valid
    expect(
      validateDatePeriod({
        start: { day: '29', month: 'Feb', year: '2024' },
        end: { day: '', month: '', year: '' },
        isPresent: true,
      }).firstError
    ).toBeNull();

    // Format range & sorting helpers
    expect(formatPeriodRange('Jan 2024', 'Dec 2025')).toBe('Jan 2024 - Dec 2025');
    expect(formatPeriodRange('12 Jan 2025', '')).toBe('12 Jan 2025');
    expect(formatPeriodRange('', '')).toBe('');

    const sorted = sortJobsByDate([
      { id: 'old', frontmatter: { from: 'Jan 2021', to: 'Dec 2022' } },
      { id: 'current', frontmatter: { from: 'Aug 2024', to: 'Present' } },
      { id: 'mid', frontmatter: { from: '12 Jan 2023' } },
    ]);
    expect(sorted.map((j) => j.id)).toEqual(['current', 'mid', 'old']);
  });

  it('supports structured Date Start / Date End with Present toggle, validation, and optional empty dates in ItemEditor', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ItemEditor
        collection="jobs"
        initialItem={null}
        onCancel={vi.fn()}
        onSave={onSave}
      />
    );

    // 1. Completely empty optional dates succeed without error
    fireEvent.change(screen.getByLabelText(/^title$/i), {
      target: { value: 'Frontend Developer' },
    });
    fireEvent.change(screen.getByLabelText(/company \/ organization/i), {
      target: { value: 'Acme Studio' },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), {
      target: { value: 'Remote' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    expect(onSave.mock.calls[0][0].frontmatter).toEqual({
      title: 'Frontend Developer',
      company: 'Acme Studio',
      location: 'Remote',
    });

    // 2. Validation blocks Month without Year and Day > 31
    onSave.mockClear();
    const startGroup = screen.getByTestId('date-start-group');
    const endGroup = screen.getByTestId('date-end-group');

    const startMonthSelect = within(startGroup).getByLabelText(/month/i) as HTMLSelectElement;
    expect(startMonthSelect.options[0].textContent).toBe('— Month —');
    expect(startMonthSelect.options).toHaveLength(13); // default + 12 months

    fireEvent.change(startMonthSelect, { target: { value: 'Jan' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(within(startGroup).getByRole('alert')).toHaveTextContent(/year is required/i);
    });
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(within(startGroup).getByLabelText(/year/i), { target: { value: '2025' } });
    fireEvent.change(within(startGroup).getByLabelText(/^date\b/i), { target: { value: '32' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(within(startGroup).getByRole('alert')).toHaveTextContent(/between 1 and 31/i);
    });
    expect(onSave).not.toHaveBeenCalled();

    // 3. Fix day & toggle Present on Date End (disables Date End inputs)
    fireEvent.change(within(startGroup).getByLabelText(/^date\b/i), { target: { value: '12' } });
    const presentCheckbox = within(endGroup).getByLabelText(/present/i);
    fireEvent.click(presentCheckbox);

    expect(within(endGroup).getByLabelText(/year/i)).toBeDisabled();
    expect(within(endGroup).getByLabelText(/month/i)).toBeDisabled();
    expect(within(endGroup).getByLabelText(/^date\b/i)).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    expect(onSave.mock.calls[0][0].frontmatter.from).toBe('12 Jan 2025');
    expect(onSave.mock.calls[0][0].frontmatter.to).toBe('Present');

    // 4. Awards structured Date / Period saves formatted range string in `year`
    onSave.mockClear();
    rerender(
      <ItemEditor
        key="awards-new"
        collection="awards"
        initialItem={null}
        onCancel={vi.fn()}
        onSave={onSave}
      />
    );

    const awardStart = screen.getByTestId('date-start-group');
    const awardEnd = screen.getByTestId('date-end-group');
    fireEvent.change(screen.getByLabelText(/^title$/i), { target: { value: '1st Place' } });
    fireEvent.change(screen.getByLabelText(/event \/ organizer/i), {
      target: { value: 'National Robotics' },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), { target: { value: 'Bandung' } });
    fireEvent.change(within(awardStart).getByLabelText(/year/i), { target: { value: '2025' } });
    fireEvent.change(within(awardStart).getByLabelText(/month/i), { target: { value: 'Jan' } });
    fireEvent.change(within(awardStart).getByLabelText(/^date\b/i), { target: { value: '12' } });
    fireEvent.change(within(awardEnd).getByLabelText(/year/i), { target: { value: '2025' } });
    fireEvent.change(within(awardEnd).getByLabelText(/month/i), { target: { value: 'Dec' } });
    fireEvent.change(within(awardEnd).getByLabelText(/^date\b/i), { target: { value: '20' } });

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
    expect(onSave.mock.calls[0][0].frontmatter.year).toBe('12 Jan 2025 - 20 Dec 2025');
  });

  it('renders public components cleanly with no empty left spacer or dangling dashes when dates are empty', () => {
    const { container } = render(
      <LightboxProvider>
        <ul>
          <WorkExperience
            entry={{
              id: 'job-nodate',
              collection: 'jobs',
              frontmatter: { title: 'No Date Role', company: 'Org', location: 'Remote' },
              body: '',
            }}
          />
          <Education
            entry={{
              id: 'edu-nodate',
              collection: 'edu',
              frontmatter: { title: 'No Date Degree', company: 'Uni', location: 'City' },
              body: '',
            }}
          />
          <Award
            entry={{
              id: 'award-nodate',
              collection: 'awards',
              frontmatter: { title: 'No Date Award', event: 'Conf', location: 'Online' },
              body: '',
            }}
          />
          <Talk
            entry={{
              id: 'talk-nodate',
              collection: 'talks',
              frontmatter: { title: 'No Date Talk', event: 'Meetup', location: 'Online' },
              body: '',
            }}
          />
          <CustomEntry
            layout="list"
            entry={{
              id: 'custom/list-nodate',
              collection: 'custom',
              category: 'notes',
              frontmatter: { title: 'No Date List Item' },
              body: '',
            }}
          />
        </ul>
      </LightboxProvider>
    );

    expect(container.querySelector('.sm\\:w-28')).toBeNull();
    expect(container.textContent).not.toContain('—');
    expect(container.textContent).not.toContain(' - ');
    expect(screen.getByText('No Date Role')).toBeInTheDocument();
    expect(screen.getByText('No Date List Item')).toBeInTheDocument();
  });

  it('renders new-item draft in Live Preview in real time (date, image, description, title) with zero duplication on submit, and uses sticky minimalist Save bar', async () => {
    let serverBundle = createBlankPortfolioBundle();
    const putBodies: any[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: true,
            pinSource: 'file',
            canInteractiveSetup: false,
            setupBlockedReason: null,
            storageMode: 'local',
            storageConfigured: true,
            authenticated: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/admin/bundle') && init?.method === 'PUT') {
        const parsed = JSON.parse(String(init.body || '{}'));
        putBodies.push(parsed);
        serverBundle = {
          ...serverBundle,
          revision: serverBundle.revision + 1,
          site: parsed.site ?? serverBundle.site,
          about: parsed.about ?? serverBundle.about,
          categories: parsed.categories ?? serverBundle.categories,
          items: parsed.items ?? serverBundle.items,
        };
        return new Response(
          JSON.stringify({ ok: true, revision: serverBundle.revision, bundle: serverBundle }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/admin/bundle')) {
        return new Response(JSON.stringify(serverBundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthStatusProvider>
          <LightboxProvider>
            <AdminDashboard />
          </LightboxProvider>
        </AuthStatusProvider>
      </MemoryRouter>
    );

    const preview = await screen.findByTestId('live-preview-panel');
    const saveBar = screen.getByTestId('draft-save-bar');
    const saveBtn = within(saveBar).getByRole('button', { name: /save changes/i });

    // Sticky bottom-center positioning & minimalist copy (no verbose subtext)
    expect(saveBar.className).toContain('fixed');
    expect(saveBar.className).toContain('bottom-6');
    expect(saveBar.className).toContain('left-1/2');
    expect(saveBar.className).toContain('-translate-x-1/2');
    expect(saveBar.className).toContain('z-50');
    expect(within(saveBar).getByText('Saved')).toBeInTheDocument();
    expect(saveBar.textContent).not.toMatch(/matches the current dashboard state/i);
    expect(within(saveBar).queryByRole('button', { name: /discard/i })).toBeNull();
    expect(saveBtn).toBeDisabled();

    // 1. Live Profile edit updates Live Preview immediately without PUT
    fireEvent.click(screen.getByRole('button', { name: /profile & about/i }));
    const nameInput = await screen.findByLabelText(/full name/i);
    fireEvent.change(nameInput, { target: { value: 'Nadia Pratama' } });

    expect(within(preview).getByText('Nadia Pratama')).toBeInTheDocument();
    expect(saveBar).toHaveTextContent(/unsaved changes/i);
    expect(within(saveBar).getByRole('button', { name: /discard/i })).toBeInTheDocument();
    expect(saveBtn).toBeEnabled();
    expect(putBodies).toHaveLength(0);

    // 2. Open "Add Volunteering" and enter Date FIRST (before Title!) -> must appear immediately in Live Preview!
    fireEvent.click(screen.getByRole('button', { name: /^content$/i }));
    fireEvent.click(screen.getByRole('button', { name: /add volunteering/i }));

    const startGroup = screen.getByTestId('date-start-group');
    const endGroup = screen.getByTestId('date-end-group');

    fireEvent.change(within(startGroup).getByLabelText(/year/i), { target: { value: '2024' } });
    fireEvent.change(within(startGroup).getByLabelText(/month/i), { target: { value: 'Aug' } });
    fireEvent.click(within(endGroup).getByLabelText(/present/i));

    // Even before typing Title, Live Preview already renders the active new item draft with date!
    expect(within(preview).getByText('Aug 2024 - Present')).toBeInTheDocument();
    expect(preview.querySelector('[data-draft-preview="true"]')).not.toBeNull();

    // Now type Title, Company, Location, Description, and add an Image URL -> all appear live!
    fireEvent.change(screen.getByLabelText(/^title$/i), { target: { value: 'Tech Mentor' } });
    fireEvent.change(screen.getByLabelText(/company \/ organization/i), {
      target: { value: 'Open Academy' },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), { target: { value: 'Jakarta' } });
    fireEvent.change(screen.getByPlaceholderText(/write a description or article/i), {
      target: { value: 'Mentoring student builders.' },
    });
    fireEvent.change(screen.getByLabelText(/image url/i), {
      target: { value: 'https://example.com/demo.jpg' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }));

    expect(within(preview).getByText('Tech Mentor')).toBeInTheDocument();
    expect(within(preview).getByText('Mentoring student builders.')).toBeInTheDocument();
    expect(preview.querySelector('img[src="https://example.com/demo.jpg"]')).not.toBeNull();
    expect(putBodies).toHaveLength(0);

    // Apply to Draft -> item persists in draft with ZERO duplication in Live Preview
    fireEvent.click(screen.getByRole('button', { name: /apply to draft/i }));
    await waitFor(() => {
      expect(within(preview).getAllByText('Tech Mentor')).toHaveLength(1);
    });
    expect(preview.querySelector('[data-draft-preview="true"]')).toBeNull();
    expect(putBodies).toHaveLength(0);

    // 3. Explicit Save Changes persists permanently via PUT /api/admin/bundle
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(putBodies).toHaveLength(1);
    });
    expect(putBodies[0].site.author.name).toBe('Nadia Pratama');
    expect(putBodies[0].items.jobs[0].frontmatter.title).toBe('Tech Mentor');
    expect(putBodies[0].items.jobs[0].frontmatter.from).toBe('Aug 2024');
    expect(putBodies[0].items.jobs[0].frontmatter.to).toBe('Present');
    expect(putBodies[0].items.jobs[0].frontmatter.images).toEqual([
      { src: 'https://example.com/demo.jpg', alt: 'Tech Mentor' },
    ]);

    await waitFor(() => {
      expect(within(saveBar).getByText('Saved')).toBeInTheDocument();
    });
    expect(saveBtn).toBeDisabled();
    expect(within(saveBar).queryByRole('button', { name: /discard/i })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/changes saved/i);
  });

  it('updates Live Preview in real time for custom categories (Projects) and removes draft cleanly on Cancel', async () => {
    const serverBundle = createBlankPortfolioBundle();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: true,
            pinSource: 'file',
            canInteractiveSetup: false,
            setupBlockedReason: null,
            storageMode: 'local',
            storageConfigured: true,
            authenticated: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/admin/bundle')) {
        return new Response(JSON.stringify(serverBundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthStatusProvider>
          <LightboxProvider>
            <AdminDashboard />
          </LightboxProvider>
        </AuthStatusProvider>
      </MemoryRouter>
    );

    const preview = await screen.findByTestId('live-preview-panel');

    // Switch to custom category: Projects
    fireEvent.click(screen.getByRole('button', { name: /^projects\b/i }));
    fireEvent.click(screen.getByRole('button', { name: /add projects/i }));

    // Fill structured Date Start & Date End + Project Name
    const startGroup = screen.getByTestId('date-start-group');
    const endGroup = screen.getByTestId('date-end-group');
    fireEvent.change(screen.getByLabelText(/project name/i), {
      target: { value: 'Realtime Canvas' },
    });
    fireEvent.change(within(startGroup).getByLabelText(/year/i), { target: { value: '2025' } });
    fireEvent.change(within(startGroup).getByLabelText(/month/i), { target: { value: 'Jan' } });
    fireEvent.change(within(startGroup).getByLabelText(/^date\b/i), { target: { value: '12' } });
    fireEvent.change(within(endGroup).getByLabelText(/year/i), { target: { value: '2025' } });
    fireEvent.change(within(endGroup).getByLabelText(/month/i), { target: { value: 'Dec' } });
    fireEvent.change(within(endGroup).getByLabelText(/^date\b/i), { target: { value: '20' } });

    expect(within(preview).getByText('Realtime Canvas')).toBeInTheDocument();
    expect(within(preview).getByText('12 Jan 2025 - 20 Dec 2025')).toBeInTheDocument();

    // Cancelling the new-item form removes the transient draft immediately
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(within(preview).queryByText('Realtime Canvas')).toBeNull();
    expect(within(preview).queryByText('12 Jan 2025 - 20 Dec 2025')).toBeNull();

    // Hidden section (Speaking) shows preview notice and allows revealing in 1 click
    fireEvent.click(screen.getByRole('button', { name: /^speaking\b/i }));
    const hiddenNotice = screen.getByTestId('hidden-section-preview-notice');
    expect(hiddenNotice).toHaveTextContent(/speaking/i);
    fireEvent.click(within(hiddenNotice).getByRole('button', { name: /show section/i }));
    expect(screen.queryByTestId('hidden-section-preview-notice')).toBeNull();
  });

  it('commits open ItemEditor directly on global Save Changes, blocks invalid open forms, and avoids false dirty state when opening Edit', async () => {
    let serverBundle = createBlankPortfolioBundle();
    serverBundle.items.jobs = [
      {
        id: 'existing-role',
        collection: 'jobs',
        frontmatter: {
          title: 'Existing Mentor',
          company: 'Legacy Org',
          location: 'Bandung',
          from: 'Jan 2023',
          to: 'Dec 2024',
        },
        body: 'Initial bio',
      },
    ];
    const putBodies: any[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: true,
            pinSource: 'file',
            canInteractiveSetup: false,
            setupBlockedReason: null,
            storageMode: 'local',
            storageConfigured: true,
            authenticated: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/admin/bundle') && init?.method === 'PUT') {
        const parsed = JSON.parse(String(init.body || '{}'));
        putBodies.push(parsed);
        serverBundle = {
          ...serverBundle,
          revision: serverBundle.revision + 1,
          site: parsed.site ?? serverBundle.site,
          about: parsed.about ?? serverBundle.about,
          categories: parsed.categories ?? serverBundle.categories,
          items: parsed.items ?? serverBundle.items,
        };
        return new Response(
          JSON.stringify({ ok: true, revision: serverBundle.revision, bundle: serverBundle }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/admin/bundle')) {
        return new Response(JSON.stringify(serverBundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthStatusProvider>
          <LightboxProvider>
            <AdminDashboard />
          </LightboxProvider>
        </AuthStatusProvider>
      </MemoryRouter>
    );

    const preview = await screen.findByTestId('live-preview-panel');
    const saveBar = screen.getByTestId('draft-save-bar');
    const saveBtn = within(saveBar).getByRole('button', { name: /save changes/i });

    // 1. Opening Edit on an existing item without modifying it must NOT flip bar to Unsaved changes
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    expect(within(saveBar).getByText('Saved')).toBeInTheDocument();
    expect(saveBtn).toBeDisabled();
    expect(preview.querySelector('[data-draft-preview="true"]')).toBeNull();

    // Modifying title flips bar to Unsaved changes & updates preview in real time
    fireEvent.change(screen.getByLabelText(/^title$/i), {
      target: { value: 'Lead Mentor' },
    });
    expect(within(preview).getByText('Lead Mentor')).toBeInTheDocument();
    expect(saveBar).toHaveTextContent(/unsaved changes/i);
    expect(saveBtn).toBeEnabled();

    // Discard reverts open edit cleanly
    fireEvent.click(within(saveBar).getByRole('button', { name: /^discard$/i }));
    expect(within(saveBar).getByText('Saved')).toBeInTheDocument();
    expect(within(preview).getByText('Existing Mentor')).toBeInTheDocument();

    // 2. Adding a new item & clicking global Save Changes directly while incomplete blocks PUT
    fireEvent.click(screen.getByRole('button', { name: /add volunteering/i }));
    fireEvent.change(screen.getByLabelText(/^title$/i), { target: { value: 'Direct Save Role' } });
    // Bar is now enabled because activeNewItemDraft exists
    expect(saveBtn).toBeEnabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/company \/ organization is required/i);
    });
    expect(putBodies).toHaveLength(0);

    // 3. Complete required fields + inverted date range -> still blocked
    fireEvent.change(screen.getByLabelText(/company \/ organization/i), {
      target: { value: 'Direct Org' },
    });
    fireEvent.change(screen.getByLabelText(/^location$/i), { target: { value: 'Jakarta' } });
    const startGroup = screen.getByTestId('date-start-group');
    const endGroup = screen.getByTestId('date-end-group');
    fireEvent.change(within(startGroup).getByLabelText(/year/i), { target: { value: '2026' } });
    fireEvent.change(within(endGroup).getByLabelText(/year/i), { target: { value: '2024' } });

    expect(screen.getByTestId('date-period-range-error')).toHaveTextContent(
      /earlier than date start/i
    );
    fireEvent.click(saveBtn);
    expect(putBodies).toHaveLength(0);

    // 4. Fix date range & click global Save Changes -> atomically commits and saves with zero duplicates
    fireEvent.change(within(endGroup).getByLabelText(/year/i), { target: { value: '2026' } });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(putBodies).toHaveLength(1);
    });
    expect(putBodies[0].items.jobs).toHaveLength(2);
    expect(putBodies[0].items.jobs[1].frontmatter.title).toBe('Direct Save Role');
    expect(within(preview).getAllByText('Direct Save Role')).toHaveLength(1);
    await waitFor(() => {
      expect(within(saveBar).getByText('Saved')).toBeInTheDocument();
    });
  });

  it('never renders [data-reveal] on Live Preview items across builtin/custom layouts while keeping public scroll-reveal intact', async () => {
    document.documentElement.classList.add('js-reveal');

    const bundle = createBlankPortfolioBundle();
    bundle.about.body = 'About bio';
    bundle.items.jobs = [
      {
        id: 'vol-1',
        collection: 'jobs',
        frontmatter: {
          title: 'Community Organizer',
          company: 'Open Source Collective',
          location: 'Jakarta',
          from: 'Jan 2024',
          to: 'Present',
          links: [{ label: 'Site', url: 'https://example.com' }],
          images: [{ src: 'https://example.com/photo.jpg', alt: 'Event photo' }],
        },
        body: 'Organized **50+** community meetups.',
      },
      {
        id: 'vol-2',
        collection: 'jobs',
        frontmatter: {
          title: 'Workshop Host',
          company: 'DevGroup',
          location: 'Bandung',
          from: '2022',
          to: '2023',
        },
        body: 'Hosted weekly workshops.',
      },
    ];
    bundle.items.edu = [
      {
        id: 'edu-1',
        collection: 'edu',
        frontmatter: {
          title: 'B.Sc. Computer Science',
          company: 'State University',
          location: 'Surabaya',
          from: '2018',
          to: '2022',
        },
        body: 'Focused on distributed systems.',
      },
    ];
    bundle.items.awards = [
      {
        id: 'award-1',
        collection: 'awards',
        frontmatter: {
          title: 'Best Open Source Hack',
          event: 'National Hackathon',
          location: 'Jakarta',
          year: 'Nov 2024',
        },
        body: 'First place winner.',
      },
    ];
    bundle.items.talks = [
      {
        id: 'talk-1',
        collection: 'talks',
        frontmatter: {
          title: 'Modern React Architecture',
          event: 'Frontend Conf',
          location: 'Remote',
          year: '10 Aug 2024',
        },
        body: 'Keynote talk.',
      },
    ];
    bundle.items.custom = [
      {
        id: 'projects/portfolio-engine',
        collection: 'custom',
        category: 'projects',
        frontmatter: {
          category: 'projects',
          title: 'Portfolio Engine',
          meta: '2025',
          role: 'Creator',
          techStack: ['React', 'TypeScript'],
        },
        body: 'Built a real-time portfolio builder.',
      },
      {
        id: 'skills/typescript',
        collection: 'custom',
        category: 'skills',
        frontmatter: {
          category: 'skills',
          title: 'TypeScript',
          skillGroup: 'Languages',
          proficiency: 95,
        },
        body: '',
      },
      {
        id: 'certifications/cloud-arch',
        collection: 'custom',
        category: 'certifications',
        frontmatter: {
          category: 'certifications',
          title: 'Cloud Architect',
          issuer: 'Cloud Academy',
          issueDate: 'Jan 2025',
        },
        body: '',
      },
      {
        id: 'publications/list-item',
        collection: 'custom',
        category: 'publications',
        frontmatter: {
          category: 'publications',
          title: 'Distributed Consensus Notes',
          meta: '2024',
        },
        body: 'Technical paper.',
      },
    ];
    // Make talks & publications visible too so all item types render in Live Preview
    bundle.categories.sections = bundle.categories.sections.map((s) =>
      s.id === 'talks' || s.id === 'publications' ? { ...s, visible: true } : s
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/status')) {
        return new Response(
          JSON.stringify({
            pinConfigured: true,
            pinSource: 'file',
            canInteractiveSetup: false,
            setupBlockedReason: null,
            storageMode: 'local',
            storageConfigured: true,
            authenticated: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/admin/bundle')) {
        return new Response(JSON.stringify(bundle), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthStatusProvider>
          <LightboxProvider>
            <AdminDashboard />
          </LightboxProvider>
        </AuthStatusProvider>
      </MemoryRouter>
    );

    const preview = await screen.findByTestId('live-preview-panel');
    expect(preview.querySelector('[data-preview-surface]')).not.toBeNull();
    // Critical regression check: no element inside Live Preview carries [data-reveal] (which .js-reveal hides at opacity: 0)
    expect(preview.querySelectorAll('[data-reveal]')).toHaveLength(0);

    // Every item field inside Volunteering & custom sections renders inside Live Preview
    expect(within(preview).getByText('Community Organizer')).toBeInTheDocument();
    expect(within(preview).getByText('Open Source Collective')).toBeInTheDocument();
    expect(within(preview).getByText(/Jan 2024 - Present/)).toBeInTheDocument();
    expect(within(preview).getByText(/community meetups/)).toBeInTheDocument();
    expect(within(preview).getByAltText('Event photo')).toBeInTheDocument();
    expect(within(preview).getByRole('button', { name: /show 1 link/i })).toBeInTheDocument();
    expect(within(preview).getByText('Portfolio Engine')).toBeInTheDocument();
    expect(within(preview).getAllByText('TypeScript')).toHaveLength(2);
    expect(within(preview).getByText('Cloud Architect')).toBeInTheDocument();
    expect(within(preview).getByText('Distributed Consensus Notes')).toBeInTheDocument();

    // Clean state: ZERO green / glowing / pulsing status dots in AdminDashboard
    const statusDotSelector =
      '.bg-emerald-500, .bg-emerald-400, .bg-green-500, .bg-green-400, .animate-pulse, .h-2.w-2.rounded-full, .h-1\\.5.w-1\\.5.rounded-full';
    expect(container.querySelectorAll(statusDotSelector)).toHaveLength(0);

    // Real-time sync: Duplicate -> Delete -> Reorder items
    const volunteeringTab = screen
      .getAllByRole('button')
      .find((b) => b.textContent?.includes('Volunteering'));
    expect(volunteeringTab).toBeDefined();
    fireEvent.click(volunteeringTab!);

    const duplicateButtons = screen.getAllByRole('button', { name: /duplicate item/i });
    fireEvent.click(duplicateButtons[0]);
    expect(within(preview).getByText('Community Organizer (Copy)')).toBeInTheDocument();
    expect(preview.querySelectorAll('[data-reveal]')).toHaveLength(0);
    // Unsaved state must ALSO have ZERO status dots
    expect(container.querySelectorAll(statusDotSelector)).toHaveLength(0);

    // Delete the duplicated item -> removed from Live Preview immediately
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const deleteButtons = screen.getAllByRole('button', { name: /delete item/i });
    fireEvent.click(deleteButtons[1]);
    expect(within(preview).queryByText('Community Organizer (Copy)')).not.toBeInTheDocument();

    // Drag & drop reorder: move vol-2 above vol-1 -> Live Preview updates item order immediately
    const dataTransfer = {
      effectAllowed: 'move',
      setData: vi.fn(),
      getData: vi.fn(),
    };
    const itemsList = screen.getByText(/drag items up or down/i).closest('div')!.querySelector('ul')!;
    const workshopRow = within(itemsList).getByText('Workshop Host').closest('li')!;
    const organizerRow = within(itemsList).getByText('Community Organizer').closest('li')!;
    fireEvent.dragStart(workshopRow, { dataTransfer });
    fireEvent.dragOver(organizerRow, { dataTransfer });
    fireEvent.drop(organizerRow, { dataTransfer });

    const previewTextBeforeSectionMove = preview.textContent || '';
    expect(previewTextBeforeSectionMove.indexOf('Workshop Host')).toBeLessThan(
      previewTextBeforeSectionMove.indexOf('Community Organizer')
    );

    // Drag & drop reorder category sections -> Live Preview updates section order immediately
    fireEvent.click(screen.getByRole('button', { name: /categories & order/i }));
    const sectionsList = screen.getByTestId('homepage-sections-list');
    const projectsSecRow = within(sectionsList)
      .getByDisplayValue('Projects')
      .closest('li')!;
    const aboutSecRow = within(sectionsList).getByDisplayValue('About').closest('li')!;
    fireEvent.dragStart(projectsSecRow, { dataTransfer });
    fireEvent.dragOver(aboutSecRow, { dataTransfer });
    fireEvent.drop(aboutSecRow, { dataTransfer });

    const previewTextAfterSectionMove = preview.textContent || '';
    expect(previewTextAfterSectionMove.indexOf('Projects')).toBeLessThan(
      previewTextAfterSectionMove.indexOf('About')
    );

    // Public PortfolioView (previewMode={false}) MUST keep data-reveal="item" so entrance animations work
    cleanup();
    const { container: publicContainer } = render(
      <MemoryRouter initialEntries={['/']}>
        <LightboxProvider>
          <PortfolioView bundle={bundle} previewMode={false} />
        </LightboxProvider>
      </MemoryRouter>
    );
    expect(publicContainer.querySelectorAll('li[data-reveal="item"]').length).toBeGreaterThan(0);
  });
});
