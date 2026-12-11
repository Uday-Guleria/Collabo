import React from 'react';
import mark from '../../assets/collabo-mark.svg';

export default function Wordmark({ withSymbol = false }) {
  return (
    <span className="wordmark">
      {withSymbol && <img className="wordmark-symbol" src={mark} alt="" />}
      collabo<span>.</span>
    </span>
  );
}
