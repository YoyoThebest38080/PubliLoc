/**
 * =============================================================================
 * PubliLoc — Erreurs spécifiques Web Service PayFiP (DGFiP)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Source officielle : Guide de mise en œuvre PayFiP Régie Web_service /
 *                     Cahier des charges TIPI DGFiP
 * =============================================================================
 */

import { AppError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';

export class PayfipError extends AppError {
  public readonly payfipFaultCode?: string;

  constructor(
    message: string,
    statusCode: HttpStatus = HttpStatus.BAD_GATEWAY,
    code = 'PAYFIP_ERROR',
    payfipFaultCode?: string,
    details?: unknown,
  ) {
    super(message, statusCode, code, details);
    this.payfipFaultCode = payfipFaultCode;
  }
}

export class PayfipSoapFaultError extends PayfipError {
  constructor(faultString: string, faultCode?: string, details?: unknown) {
    super(
      `Erreur retournée par le service PayFiP (DGFiP) : ${faultString}`,
      HttpStatus.BAD_GATEWAY,
      'PAYFIP_SOAP_FAULT',
      faultCode,
      details,
    );
  }
}

export class PayfipNetworkError extends PayfipError {
  constructor(message: string, details?: unknown) {
    super(
      `Impossible de joindre le web service PayFiP (DGFiP) : ${message}`,
      HttpStatus.SERVICE_UNAVAILABLE,
      'PAYFIP_NETWORK_ERROR',
      undefined,
      details,
    );
  }
}

export class PayfipTransactionNotFoundError extends PayfipError {
  constructor(idOp: string) {
    super(
      `La transaction PayFiP [${idOp}] est inconnue ou son résultat n'est pas encore disponible auprès de la DGFiP.`,
      HttpStatus.NOT_FOUND,
      'PAYFIP_TRANSACTION_NOT_FOUND',
      'P1',
    );
  }
}
