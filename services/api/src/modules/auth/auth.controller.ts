import { Body, Controller, ForbiddenException, Get, HttpException, HttpStatus, Post, Req, UseGuards, UsePipes } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { loginSchema, registerSchema } from '@smetka/validation';
import type { TLoginInput, TRegisterInput } from '@smetka/validation';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { IAuthenticatedUser } from '../../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReportRateLimiter, senderOf } from '../site-reports/site-reports.helpers.js';
import { AuthService } from './auth.service.js';
import { LOGIN_ATTEMPTS_PER_WINDOW, LOGIN_ATTEMPTS_SITE_PER_WINDOW, LOGIN_WINDOW_MS } from './auth.constants.js';

/** sign-up is closed unless AUTH_SIGNUP_ENABLED=true (existing accounts still log in) */
export const isSignupEnabled = (): boolean => process.env.AUTH_SIGNUP_ENABLED === 'true';

@Controller('auth')
export class AuthController {
  /** login tries per address and site-wide, against password guessing */
  private readonly loginLimiter = new ReportRateLimiter(
    LOGIN_ATTEMPTS_PER_WINDOW,
    LOGIN_ATTEMPTS_SITE_PER_WINDOW,
    LOGIN_WINDOW_MS,
  );

  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @UsePipes(new ZodValidationPipe(registerSchema))
  async register(@Body() body: TRegisterInput) {
    if (!isSignupEnabled()) throw new ForbiddenException('Sign-up is closed');
    return this.authService.register(body);
  }

  @Post('login')
  async login(@Body(new ZodValidationPipe(loginSchema)) body: TLoginInput, @Req() req: FastifyRequest) {
    if (!this.loginLimiter.allow(senderOf(req.headers, req.ip))) {
      throw new HttpException('too many login attempts, try again later', HttpStatus.TOO_MANY_REQUESTS);
    }
    return this.authService.login(body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: IAuthenticatedUser) {
    return this.authService.getMe(user.sub);
  }
}
