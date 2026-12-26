import { demoState, forecast, pulse } from 'quotachime';
import { watch } from 'quotachime/node';
const state = demoState();
const result = forecast(state, state.windows['codex-300']);
if (result.reason === 'ready') console.log(result.rate);
console.log(pulse(state), typeof watch);
