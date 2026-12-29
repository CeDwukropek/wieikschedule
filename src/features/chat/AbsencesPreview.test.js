import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AbsencesPreview from './AbsencesPreview';

const proposal = {
  type: 'absences', id: 'p1',
  marks: [{ event_id: 'e1', status: 'absent', previous: null, subject: 'Metrologia', label: 'wt., 8.12, 09:15 · Laboratorium', group: 'Lk1' }],
  limits: [{ faculty: 'EiAs3', subject: 'Metrologia', group: null, max: 3, previous: null, absent_count: 1, from_suggestion: true }],
};

test('shows the marks and limits and saves the whole preview with one button', async () => {
  const onConfirm = jest.fn().mockResolvedValue({});
  render(<AbsencesPreview proposal={proposal} onConfirm={onConfirm} />);
  expect(screen.getByText('Nie byłem')).toBeInTheDocument();
  expect(screen.getByText('propozycja starosty')).toBeInTheDocument();
  expect(screen.getByText(/maks\. 3/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Zatwierdź (2)' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Zapisano.'));
  expect(onConfirm).toHaveBeenCalledWith(proposal);
});

test('without a way to save it says so instead of offering the button', () => {
  render(<AbsencesPreview proposal={proposal} />);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByText(/Zaloguj się/)).toBeInTheDocument();
});
