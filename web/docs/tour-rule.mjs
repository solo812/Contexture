// Render the same example for the README capture and the offline docs.
// Native radios let the reader try the three offered times without sending a request.
import { createElement as h } from 'react';
import { ArrowRight, Braces, CalendarDays, Check, CircleCheck, CircleX, Server } from 'lucide-react';

const span = (className, ...children) => h('span', { className }, ...children);
const icon = (shape, size = 18) => h(shape, { size, 'aria-hidden': true, strokeWidth: 2 });
const slots = [
  [23, '9 AM tomorrow', '422', 'Too soon', 'The buyer needs one more hour of notice.'],
  [24, '10 AM tomorrow', '200', 'Accepted', 'A calendar requiring more than 24 hours hides a valid slot.'],
  [48, '10 AM in two days', '200', 'Accepted', 'This time clears the minimum by a full day.'],
];

export function TourRule() {
  return h('span', { className: 'tour-rule', role: 'group', 'aria-label': 'Showing notice simulator' },
    span('tr-top', span('tr-key', 'TOUR-01'), 'Minimum notice'),
    span('tr-question', 'Which showings pass the 24-hour rule?'),
    span('tr-intro', 'It’s 10 AM today. Follow a showing request through the API.'),
    span('tr-options', ...slots.map(([hours, time]) =>
      h('label', { key: hours },
        h('input', { type: 'radio', name: 'notice', value: hours, defaultChecked: hours === 24,
          'aria-label': time + ', ' + hours + ' hours’ notice', 'aria-controls': 'tour-response-' + hours }),
        span('tr-time', time),
        span('tr-hours', hours + ' hours'),
      ))),
    ...slots.map(([hours, , status, result, reason]) =>
      h('span', { key: hours, className: 'tr-example', 'data-hours': hours, id: 'tour-response-' + hours },
        span('tr-flow',
          span('tr-node', span('tr-title', icon(CalendarDays), 'Request'), span('tr-value', 'POST /api/tours'), span('tr-info', 'hours = ' + hours)),
          icon(ArrowRight, 21),
          span('tr-node', span('tr-title', icon(Braces), 'Reject if'), span('tr-value', 'hours < 24'), span('tr-info', hours + ' < 24 is ' + (hours < 24))),
          icon(ArrowRight, 21),
          span('tr-node', span('tr-title', icon(Server), 'Response'), span('tr-result', icon(status === '200' ? CircleCheck : CircleX), result), span('tr-info', 'HTTP ' + status))),
        span('tr-note', icon(Check), span('', h('strong', null, hours === 24 ? 'Exactly 24 hours qualifies. ' : result + '. '), reason))
      ))
  );
}
