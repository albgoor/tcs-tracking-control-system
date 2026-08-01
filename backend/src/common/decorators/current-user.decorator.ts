import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** Runtime class so Nest emitDecoratorMetadata can reference AuthUser safely. */
export class AuthUser {
  id: string;
  email: string;
  role: string;
  companyId?: string | null;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthUser }>();
    return request.user;
  },
);
