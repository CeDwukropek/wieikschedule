import { render, screen, fireEvent } from '@testing-library/react';
import NotificationSettings from './NotificationSettings';

const base = { support: 'ready', permission: 'default', ready: true, on: false, topics: ['reminders', 'changes'], busy: false, error: '',
  turnOn: jest.fn(), turnOff: jest.fn(), toggleTopic: jest.fn(), test: jest.fn(), canEnable: true, remindersHint: '' };

test('off: one button turns notifications on', () => {
  render(<NotificationSettings {...base} />);
  fireEvent.click(screen.getByRole('button', { name: 'Włącz powiadomienia' }));
  expect(base.turnOn).toHaveBeenCalled();
});

test('on: topics can be switched and a test sent', () => {
  render(<NotificationSettings {...base} on topics={['reminders']} />);
  expect(screen.getByText('Włączone na tym urządzeniu')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: /Przypomnienia/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Zmiany od starosty/ })).not.toBeChecked();
  fireEvent.click(screen.getByRole('checkbox', { name: /Zmiany od starosty/ }));
  expect(base.toggleTopic).toHaveBeenCalledWith('changes');
  fireEvent.click(screen.getByRole('button', { name: 'Wyślij próbne' }));
  expect(base.test).toHaveBeenCalled();
});

test('blocked, iPhone in Safari and no plan chosen each explain what to do', () => {
  const { rerender } = render(<NotificationSettings {...base} permission="denied" />);
  expect(screen.getByText(/blokuje powiadomienia/)).toBeInTheDocument();
  rerender(<NotificationSettings {...base} support="ios-install" />);
  expect(screen.getByText(/Do ekranu początkowego/)).toBeInTheDocument();
  rerender(<NotificationSettings {...base} canEnable={false} />);
  expect(screen.getByRole('button', { name: 'Włącz powiadomienia' })).toBeDisabled();
});
