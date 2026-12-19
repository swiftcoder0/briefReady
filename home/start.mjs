// A client review never initializes the owner's account or project library.
import {clientReview} from "./collaboration.mjs";
import {clientAgreement} from "./agreements.mjs";
if(location.hash.startsWith("#agree="))await clientAgreement(location.hash.slice(7));
else await clientReview(location.hash.slice(7));
