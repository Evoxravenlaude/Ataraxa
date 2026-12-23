// Offline run of the logger against the mocked Lighter responses.
require('../../tests/site/mock_lighter').install();
process.env.SYMS = 'NVDA,TSLA,AAPL,MSFT,META,AMZN';
require('../log_funding.js');
