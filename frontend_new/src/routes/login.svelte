<script lang="ts">
  let email = $state('');
  let password = $state('');
  let emailError = $state('');
  let passwordError = $state('');
  let isSubmitting = $state(false);

  // Email validation regex
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function validateEmail(): boolean {
    if (!email) {
      emailError = 'Email is required';
      return false;
    }
    if (!emailRegex.test(email)) {
      emailError = 'Please enter a valid email address';
      return false;
    }
    emailError = '';
    return true;
  }

  function validatePassword(): boolean {
    if (!password) {
      passwordError = 'Password is required';
      return false;
    }
    passwordError = '';
    return true;
  }

  function validateForm(): boolean {
    const isEmailValid = validateEmail();
    const isPasswordValid = validatePassword();
    return isEmailValid && isPasswordValid;
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();

    // Validate form before submission
    if (!validateForm()) {
      return;
    }

    isSubmitting = true;

    try {
      // TODO: Call login API endpoint
      // const response = await fetch('/api/auth/login', {
      //   method: 'POST',
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify({ email, password })
      // });
      //
      // if (response.ok) {
      //   // Redirect to dashboard or home page
      //   window.location.href = '/#/search';
      // } else {
      //   // Handle error response
      //   const error = await response.json();
      //   console.error('Login failed:', error);
      // }

      console.log('Login attempt with:', { email, password });
    } catch (error) {
      console.error('Login error:', error);
    } finally {
      isSubmitting = false;
    }

  }
</script>

<div class="min-h-screen bg-background">
  <div class="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
    <div class="w-full max-w-md space-y-8">
      <h1 class="text-center text-3xl font-bold tracking-tight text-foreground md:text-4xl">
        Log In
      </h1>

      <form onsubmit={handleSubmit} class="mt-8 space-y-6">
        <!-- Email Input -->
        <div>
          <input
            id="email"
            type="email"
            bind:value={email}
            onblur={validateEmail}
            placeholder="Email"
            class="block w-full rounded-lg border bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 {emailError
              ? 'border-destructive focus:ring-destructive'
              : 'border-input focus:ring-ring'}"
          />
          {#if emailError}
            <p class="mt-2 text-sm text-destructive">{emailError}</p>
          {/if}
        </div>

        <!-- Password Input -->
        <div>
          <input
            id="password"
            type="password"
            bind:value={password}
            onblur={validatePassword}
            placeholder="Password"
            class="block w-full rounded-lg border bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 {passwordError
              ? 'border-destructive focus:ring-destructive'
              : 'border-input focus:ring-ring'}"
          />
          {#if passwordError}
            <p class="mt-2 text-sm text-destructive">{passwordError}</p>
          {/if}
        </div>

        <!-- Submit Button -->
        <button
          type="submit"
          disabled={isSubmitting}
          class="flex w-full justify-center rounded-lg bg-primary px-4 py-3 text-base font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? 'Logging In...' : 'Log In'}
        </button>
      </form>
    </div>
  </div>
</div>
