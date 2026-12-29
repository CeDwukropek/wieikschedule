import { fireEvent, render, screen } from '@testing-library/react';
import SubjectNotes from './SubjectNotes';

test('a subject gets a folder or a link when the field is left; a bad value is not saved', () => {
  const onChoose = jest.fn();
  render(<SubjectNotes names={['Fizyka', 'MUD']} chosen={{ MUD: { folder: 'Sem3/MUD' } }} onChoose={onChoose}/>);
  expect(screen.getByLabelText('MUD')).toHaveValue('Sem3/MUD');
  const physics = screen.getByLabelText('Fizyka');
  fireEvent.change(physics, { target: { value: 'https://drive.google.com/x' } });
  fireEvent.blur(physics);
  expect(onChoose).toHaveBeenCalledWith('Fizyka', { url: 'https://drive.google.com/x' });
  fireEvent.change(physics, { target: { value: '../poza' } });
  fireEvent.blur(physics);
  expect(onChoose).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/bez „..”/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('MUD'), { target: { value: '' } });
  fireEvent.blur(screen.getByLabelText('MUD'));
  expect(onChoose).toHaveBeenLastCalledWith('MUD', null);
});

test('the assistant reads notes only when turned on; the cloud is a separate choice', () => {
  const onAssistant = jest.fn();
  const { rerender } = render(<SubjectNotes names={[]} onChoose={jest.fn()} assistant={{ use: false, cloud: false }} onAssistant={onAssistant}/>);
  expect(screen.queryByLabelText(/w chmurze/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/czytać moje notatki/));
  expect(onAssistant).toHaveBeenCalledWith({ use: true, cloud: false });
  rerender(<SubjectNotes names={[]} onChoose={jest.fn()} assistant={{ use: true, cloud: false }} onAssistant={onAssistant}/>);
  expect(screen.getByText(/Tylko z modelem działającym na Twoim serwerze/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/w chmurze/));
  expect(onAssistant).toHaveBeenLastCalledWith({ use: true, cloud: true });
});
