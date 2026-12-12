import React from 'react'

export default function TimeSlots({ slots, selected, onSelect, label }) {
  return (
    <div className="time-slots" role="group" aria-label={label}>
      {slots.map((slot) => (
        <button
          key={slot}
          type="button"
          aria-pressed={selected === slot}
          className={`time-slot time-slot--${selected === slot ? 'selected' : 'available'}`}
          onClick={() => onSelect(slot)}
        >
          {slot}
        </button>
      ))}
    </div>
  )
}
