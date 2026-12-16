import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import {
  changeEmailSchema,
  changePasswordSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@smetka/validation';
import type {
  TChangeEmailInput,
  TChangePasswordInput,
  TDeleteAccountInput,
  TForgotPasswordInput,
  TLoginInput,
  TRefreshTokenInput,
  TRegisterInput,
  TResendVerificationInput,
  TResetPasswordInput,
  TVerifyEmailInput,
} from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReportRateLimiter, senderOf } from '../site-reports/site-reports.helpers.js';
import { AuthService } from './auth.service.js';
import {
  EMAIL_REQUESTS_PER_ADDRESS,
  EMAIL_REQUESTS_PER_SENDER,
  EMAIL_REQUESTS_SITE_PER_WINDOW,
  EMAIL_WINDOW_MS,
  LOGIN_ATTEMPTS_PER_WINDOW,
  LOGIN_ATTEMPTS_SITE_PER_WINDOW,
  LOGIN_WINDOW_MS,
  SIGNUPS_PER_SENDER,
  SIGNUPS_SITE_PER_WINDOW,
  SIGNUP_WINDOW_MS,
  REFRESH_ATTEMPTS_PER_WINDOW,
  TOKEN_ATTEMPTS_PER_WINDOW,
} from './auth.constants.js';

/** sign-up is closed unless AUTH_SIGNUP_ENABLED=true (existing accounts still log in) */
export const isSignupEnabled = (): boolean => process.env.AUTH_SIGNUP_ENABLED === 'true';

/** the browser or phone, kept on the session for a future device list */
const deviceOf = (req: FastifyRequest): string | undefined => req.headers['user-agent']?.slice(0, 200);

const tooMany = () => new HttpException('too many attempts, try again later', HttpStatus.TOO_MANY_REQUESTS);

// Every route here is on the public API (smetka.mk). Its CORS allows GET,
// POST and DELETE only, so account changes are POSTs.
@Controller('auth')
export class AuthController {
  /** login tries per sender and site-wide, and per account (guessing one
   *  password from many addresses) */
  private readonly loginLimiter = new ReportRateLimiter(LOGIN_ATTEMPTS_PER_WINDOW, LOGIN_ATTEMPTS_SITE_PER_WINDOW, LOGIN_WINDOW_MS);
  private readonly loginAccountLimiter = new ReportRateLimiter(LOGIN_ATTEMPTS_PER_WINDOW, Infinity, LOGIN_WINDOW_MS);
  /** emails we send on request: per sender, per address, site-wide */
  private readonly emailLimiter = new ReportRateLimiter(EMAIL_REQUESTS_PER_SENDER, EMAIL_REQUESTS_SITE_PER_WINDOW, EMAIL_WINDOW_MS);
  private readonly emailAddressLimiter = new ReportRateLimiter(EMAIL_REQUESTS_PER_ADDRESS, Infinity, EMAIL_WINDOW_MS);
  /** reset and confirm links tried, per sender */
  private readonly tokenLimiter = new ReportRateLimiter(TOKEN_ATTEMPTS_PER_WINDOW, Infinity, LOGIN_WINDOW_MS);
  /** sign-ups per sender and site-wide: each one sends a confirm email */
  private readonly signupLimiter = new ReportRateLimiter(SIGNUPS_PER_SENDER, SIGNUPS_SITE_PER_WINDOW, SIGNUP_WINDOW_MS);
  /** refreshes per sender */
  private readonly refreshLimiter = new ReportRateLimiter(REFRESH_ATTEMPTS_PER_WINDOW, Infinity, LOGIN_WINDOW_MS);

  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body(new ZodValidationPipe(registerSchema)) body: TRegisterInput, @Req() req: FastifyRequest) {
    if (!isSignupEnabled()) throw new ForbiddenException('Sign-up is closed');
    if (!this.signupLimiter.allow(senderOf(req.headers, req.ip))) throw tooMany();
    return this.authService.register(body);
  }

  @Post('login')
  async login(@Body(new ZodValidationPipe(loginSchema)) body: TLoginInput, @Req() req: FastifyRequest) {
    if (!this.loginLimiter.allow(senderOf(req.headers, req.ip)) || !this.loginAccountLimiter.allow(body.email.toLowerCase())) {
      throw tooMany();
    }
    return this.authService.login(body, deviceOf(req));
  }

  /** the device's refresh token for a new access token and refresh token */
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body(new ZodValidationPipe(refreshTokenSchema)) body: TRefreshTokenInput, @Req() req: FastifyRequest) {
    if (!this.refreshLimiter.allow(senderOf(req.headers, req.ip))) throw tooMany();
    return this.authService.refresh(body.refreshToken);
  }

  /** sign out on this device: its session ends, other devices stay signed in */
  @Post('logout')
  @HttpCode(200)
  async logout(@Body(new ZodValidationPipe(refreshTokenSchema)) body: TRefreshTokenInput, @Req() req: FastifyRequest) {
    if (!this.refreshLimiter.allow(senderOf(req.headers, req.ip))) throw tooMany();
    return this.authService.logout(body.refreshToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: IAuthenticatedUser) {
    return this.authService.getMe(user.sub);
  }

  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: TForgotPasswordInput, @Req() req: FastifyRequest) {
    if (!this.emailLimiter.allow(senderOf(req.headers, req.ip))) throw tooMany();
    // over the per-address limit: answer as usual, send nothing
    if (!this.emailAddressLimiter.allow(body.email.toLowerCase())) return { ok: true };
    return this.authService.forgotPassword(body);
  }

  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) body: TResetPasswordInput, @Req() req: FastifyRequest) {
    if (!this.tokenLimiter.allow(senderOf(req.headers, req.ip))) throw tooMany();
    return this.authService.resetPassword(body);
  }

  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body(new ZodValidationPipe(verifyEmailSchema)) body: TVerifyEmailInput, @Req() req: FastifyRequest) {
    if (!this.tokenLimiter.allow(senderOf(req.headers, req.ip))) throw tooMany();
    return this.authService.verifyEmail(body.token);
  }

  @Post('resend-verification')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async resendVerification(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(resendVerificationSchema)) body: TResendVerificationInput,
  ) {
    if (!this.emailAddressLimiter.allow(user.email.toLowerCase())) throw tooMany();
    return this.authService.resendVerification(user.sub, body.locale);
  }

  @Post('change-password')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @CurrentUser() user: IAuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: TChangePasswordInput,
    @Req() req: FastifyRequest,
  ) {
    if (!this.loginAccountLimiter.allow(user.email.toLowerCase())) throw tooMany();
    return this.authService.changePassword(user.sub, body, deviceOf(req));
  }

  @Post('change-email')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async changeEmail(@CurrentUser() user: IAuthenticatedUser, @Body(new ZodValidationPipe(changeEmailSchema)) body: TChangeEmailInput) {
    if (!this.loginAccountLimiter.allow(user.email.toLowerCase()) || !this.emailAddressLimiter.allow(body.newEmail.toLowerCase())) {
      throw tooMany();
    }
    return this.authService.changeEmail(user.sub, body);
  }

  @Post('delete-account')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  async deleteAccount(@CurrentUser() user: IAuthenticatedUser, @Body(new ZodValidationPipe(deleteAccountSchema)) body: TDeleteAccountInput) {
    if (!this.loginAccountLimiter.allow(user.email.toLowerCase())) throw tooMany();
    await this.authService.deleteAccount(user.sub, body);
  }

  @Get('export')
  @UseGuards(JwtAuthGuard)
  async exportAccount(@CurrentUser() user: IAuthenticatedUser) {
    return this.authService.exportAccount(user.sub);
  }
}
